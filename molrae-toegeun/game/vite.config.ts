import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import { V3_PROSE_KEYS, V3_PROSE_TABLES } from './src/content/layoutGen/proseKeys';

/**
 * T-140: ?url로 내보내는 JSON 에셋(아트 산출물 sheet.json·anims.json)은 들여쓰기된 원본 그대로 복사되어
 * 약 55KB가 공백이었다. 원본(game/assets, 아트 소유)은 건드리지 않고 빌드 산출물에서만 공백을 없앤다(내용 동일).
 */
/** 아틀라스 텍스처 키(src/render/sprites.ts ATLAS_KEY와 같아야 함) */
const ATLAS_KEY_BUILD = 'sprites';

function minifyJsonAssets(): Plugin {
  return {
    name: 'mt-minify-json-assets',
    apply: 'build',
    generateBundle(_opts, bundle) {
      for (const out of Object.values(bundle)) {
        if (out.type !== 'asset' || !out.fileName.endsWith('.json')) continue;
        const src = typeof out.source === 'string' ? out.source : new TextDecoder().decode(out.source);
        const json = JSON.parse(src) as { frames?: unknown; meta?: unknown };
        // T-145: 텍스처 아틀라스(JSON Hash)의 자르지 않은 프레임은 Phaser JSONHash 파서가 frame·anchor만 읽는다
        // (trimmed가 false면 sourceSize·spriteSourceSize 미사용, rotated false 기본) → 빌드 산출물에서만 뺌. 원본은 그대로
        if (json.meta && json.frames && typeof json.frames === 'object' && !Array.isArray(json.frames)) {
          for (const f of Object.values(json.frames as Record<string, Record<string, unknown>>)) {
            if (f['trimmed'] === false) { delete f['trimmed']; delete f['sourceSize']; delete f['spriteSourceSize']; }
            if (f['rotated'] === false) delete f['rotated'];
          }
        }
        // T-151(D-102 한도 유지): 애니메이션 JSON에서 Phaser 3.90 기본값과 같은 필드·아틀라스 키 반복을 뺀다(원본 그대로, 빌드 산출물만).
        // 빠진 아틀라스 키는 BootScene이 defaultTextureKey = ATLAS_KEY로 되돌린다. 프레임 순서·이름·frameRate·repeat는 그대로
        const an = (json as { anims?: unknown }).anims;
        if (Array.isArray(an)) {
          const DEF: Record<string, unknown> = { delay: 0, repeatDelay: 0, yoyo: false, showOnStart: false, hideOnComplete: false, skipMissedFrames: true, type: 'frame' };
          for (const a of an as Record<string, unknown>[]) {
            for (const [k, v] of Object.entries(DEF)) if (a[k] === v) delete a[k];
            if (a['defaultTextureKey'] === ATLAS_KEY_BUILD) delete a['defaultTextureKey'];
            if (Array.isArray(a['frames'])) for (const f of a['frames'] as Record<string, unknown>[]) {
              if (f['duration'] === 0) delete f['duration'];
              if (f['key'] === ATLAS_KEY_BUILD) delete f['key'];
            }
          }
        }
        out.source = JSON.stringify(json);
      }
    },
  };
}


/**
 * T-210: 스프라이트 아틀라스(sheet.json)·애니메이션(anims.json)을 빌드 시 압축형으로 바꿔 가상 모듈로 내보낸다(원본은 그대로).
 * 형식: { a: 앵커[[x,y]..], s: 모양[[이름[], xy[], 크기·앵커 런[w,h,앵커idx(-1=없음),개수..], 애니[[상대키,fps,repeat(-1이면 0, n이면 n+1),[그룹 내 idx..]]..]]..],
 *        g: [[그룹, 모양idx]..](원본 프레임 순서 유지), x: 그룹을 넘나드는 애니[[키,fps,repeat,[전체 프레임명..]]..] }
 * 같은 모양(캐릭터 변형 등)은 한 번만 담는다. 런타임 복원은 src/render/spritePack.ts. 개발 서버·빌드 모두 같은 경로를 쓴다.
 */
function spritePack(): Plugin {
  const VID = 'virtual:sprite-pack';
  const dir = fileURLToPath(new URL('./assets/sprites/', import.meta.url));
  type Anim = { key: string; frameRate: number; repeat: number; frames: { frame: string }[] };
  return {
    name: 'mt-sprite-pack',
    resolveId(source) { return source === VID ? '\0' + VID : null; },
    load(id) {
      if (id !== '\0' + VID) return null;
      this.addWatchFile(dir + 'sheet.json');
      this.addWatchFile(dir + 'anims.json');
      const sheet = JSON.parse(readFileSync(dir + 'sheet.json', 'utf8')) as { frames: Record<string, { frame: { x: number; y: number; w: number; h: number }; anchor?: { x: number; y: number } }> };
      const anims = JSON.parse(readFileSync(dir + 'anims.json', 'utf8')) as { anims: Anim[] };
      const anchors: [number, number][] = [];
      // 그룹(이름 앞 '/' 이전)별로 연속 구간 수집. 같은 이름이 떨어져 다시 나오면 별도 구간(순서 보존)
      type G = { name: string; names: string[]; xy: number[]; runs: number[]; anims: unknown[] };
      const groups: G[] = [];
      const where = new Map<string, [G, number]>();
      for (const [name, f] of Object.entries(sheet.frames)) {
        const slash = name.indexOf('/');
        const g = slash < 0 ? '' : name.slice(0, slash);
        let cur = groups[groups.length - 1];
        if (!cur || cur.name !== g) {
          cur = { name: g, names: [], xy: [], runs: [], anims: [] }; groups.push(cur);
        }
        let ai = -1; // 앵커 없는 프레임은 -1(피벗 미지정)
        if (f.anchor) {
          const an: [number, number] = [f.anchor.x, f.anchor.y];
          ai = anchors.findIndex((a) => a[0] === an[0] && a[1] === an[1]);
          if (ai < 0) { ai = anchors.length; anchors.push(an); }
        }
        where.set(name, [cur, cur.names.length]);
        cur.names.push(slash < 0 ? name : name.slice(slash + 1));
        cur.xy.push(f.frame.x, f.frame.y);
        const r = cur.runs, L = r.length;
        if (L && r[L - 4] === f.frame.w && r[L - 3] === f.frame.h && r[L - 2] === ai) r[L - 1]!++;
        else r.push(f.frame.w, f.frame.h, ai, 1);
      }
      const cross: unknown[] = [];
      for (const a of anims.anims) {
        if (!Number.isInteger(a.repeat) || a.repeat < -1) throw new Error('sprite-pack: repeat 값 확인 필요 ' + a.key);
        // T-312: 반복 횟수(1회 이상) 지원. 부호화 -1 → 0, n ≥ 0 → n + 1(기존 0 → 1 그대로)
        const rep = a.repeat === -1 ? 0 : a.repeat + 1;
        const locs = a.frames.map((fr) => { const w = where.get(fr.frame); if (!w) throw new Error('sprite-pack: 없는 프레임 ' + fr.frame); return w; });
        const g = locs[0]?.[0];
        if (g && g.name && locs.every((w) => w[0] === g) && a.key.startsWith(g.name + '/')) g.anims.push([a.key.slice(g.name.length + 1), a.frameRate, rep, locs.map((w) => w[1])]);
        else cross.push([a.key, a.frameRate, rep, a.frames.map((fr) => fr.frame)]);
      }
      const shapes: unknown[] = [];
      const shapeIdx = new Map<string, number>();
      const gl = groups.map((g) => {
        const body = [g.names, g.xy, g.runs, g.anims];
        const k = JSON.stringify(body);
        let i = shapeIdx.get(k);
        if (i === undefined) { i = shapes.length; shapes.push(body); shapeIdx.set(k, i); }
        return [g.name, i];
      });
      return 'export default ' + JSON.stringify({ a: anchors, s: shapes, g: gl, x: cross }) + ';';
    },
  };
}

/**
 * T-155(D-102·D-073): Phaser 커스텀 빌드. 프로덕션 빌드에서만 `phaser`를 phaser-custom/phaser-custom.js(쓰는 모듈만 모은 진입점)로 바꾸고,
 * Phaser 소스(node_modules/phaser/src, CommonJS)의 빌드 플래그 `typeof X`를 공식 dist 빌드(config/webpack.dist.config.js)와 같은 값으로 치환한다.
 * 개발 서버·타입체크·node 스크립트는 원래 패키지 그대로다.
 */
const PHASER_FLAGS: Record<string, boolean> = {
  CANVAS_RENDERER: true, WEBGL_RENDERER: true, WEBGL_DEBUG: false, EXPERIMENTAL: false,
  PLUGIN_3D: false, PLUGIN_CAMERA3D: false, PLUGIN_FBINSTANT: false, FEATURE_SOUND: true,
};
/**
 * T-300(REQ-042·D-213): 게임이 쓰지 않는 WebGL 기능을 프로덕션 번들에서 뺀다(개발 서버는 원래 패키지 그대로).
 *  - FX(프리·포스트): main.ts 게임 설정 disablePreFX·disablePostFX=true라 PipelineManager가 FX 클래스를 등록·생성하지 않는다
 *    → FX 파이프라인 묶음·FX 컨트롤러 묶음·FXPipeline을 빈 모듈로 바꾼다. FX 컴포넌트(postFX 객체)는 남지만 addGlow 등은 부르지 않는다.
 *  - 기본 파이프라인 중 Rope·Light2D·PointLight: 로프·포인트라이트 오브젝트·조명(lights)을 쓰지 않으므로 등록 목록에서 뺀다(셰이더 컴파일도 줄어듦).
 *  새로 preFX/postFX·setPipeline('Light2D')·Rope·PointLight를 쓰면 이 목록을 되돌려야 한다(없으면 프로덕션에서만 실패).
 */
const CAMERA_FX_STUB = `function E(c){this.camera=c;this.isRunning=false;this.isComplete=false;}
E.prototype.start=function(){throw new Error('카메라 효과 제외됨');};
E.prototype.reset=E.prototype.update=E.prototype.preRender=E.prototype.postRenderCanvas=E.prototype.postRenderWebGL=E.prototype.effectComplete=function(){return false;};
E.prototype.destroy=function(){this.camera=null;};
module.exports={Fade:E,Flash:E,Pan:E,RotateTo:E,Shake:E,Zoom:E};`;
const PHASER_STUBS: Record<string, string> = {
  'fx/index.js': 'module.exports = {};',
  'renderer/webgl/pipelines/fx/index.js': 'module.exports = {};',
  // T-318: 카메라 효과(fade·flash·shake·pan·rotateTo·zoom)를 쓰지 않음 → Camera가 만들고 매 프레임 부르는 메서드만 가진 빈 효과(isRunning 항상 false)
  'cameras/2d/effects/index.js': CAMERA_FX_STUB,
  // T-318: 마스크(setMask·createBitmapMask·createGeometryMask) 미사용 → 마스크 클래스(Mask 컴포넌트에서만 참조)와 BitmapMask 파이프라인 제외
  'display/mask/BitmapMask.js': "module.exports = function () { throw new Error('BitmapMask 제외됨'); };",
  'display/mask/GeometryMask.js': "module.exports = function () { throw new Error('GeometryMask 제외됨'); };",
  // T-318: 비트맵 폰트는 bitmapFonts.ts가 직접 캐시에 등록 → BitmapText의 정적 파서 2개(XML·아틀라스) 미사용
  'gameobjects/bitmaptext/ParseXMLBitmapFont.js': "module.exports = function () { throw new Error('ParseXMLBitmapFont 제외됨'); };",
  'gameobjects/bitmaptext/ParseFromAtlas.js': "module.exports = function () { throw new Error('ParseFromAtlas 제외됨'); };",
  // T-318: 스프라이트시트(load.spritesheet·addSpriteSheet*) 미사용(JSON 아틀라스만)
  'textures/parsers/SpriteSheet.js': "module.exports = function () { throw new Error('SpriteSheet 제외됨'); };",
  'textures/parsers/SpriteSheetFromAtlas.js': "module.exports = function () { throw new Error('SpriteSheetFromAtlas 제외됨'); };",
  // T-318: math/index.js(Math 전체 색인: 이징·보간·퍼지·각도 등)는 core/Config.js(RND 생성)와 GetAdvancedValue(RND 사용)만 require한다.
  //  둘이 쓰는 RandomDataGenerator·RND만 남긴다(게임 코드의 Phaser.Math는 phaser-custom.js가 개별 모듈로 따로 내보냄)
  'math/index.js': "module.exports = { RandomDataGenerator: require('./random-data-generator/RandomDataGenerator'), RND: null };",
  // T-312: PathFollower 게임 오브젝트(커브·경로)를 안 쓰므로 그 믹스인도 빈 객체로(Components 색인에서만 참조)
  'gameobjects/components/PathFollower.js': 'module.exports = {};',
  // T-312: 압축 텍스처(KTX·PVR)·XML 아틀라스·Unity 아틀라스 파서는 TextureManager의 해당 add 메서드에서만 쓰인다(게임은 JSON 아틀라스·이미지만 로드)
  'textures/parsers/KTXParser.js': "module.exports = function () { throw new Error('KTX 제외됨'); };",
  'textures/parsers/PVRParser.js': "module.exports = function () { throw new Error('PVR 제외됨'); };",
  'textures/parsers/AtlasXML.js': "module.exports = function () { throw new Error('AtlasXML 제외됨'); };",
  'textures/parsers/UnityYAML.js': "module.exports = function () { throw new Error('UnityYAML 제외됨'); };",
  'renderer/webgl/pipelines/FXPipeline.js': "module.exports = function () { throw new Error('FXPipeline 제외됨(disablePreFX)'); };",
};
const PIPELINE_DROP_RE = /^\s*(var (LightPipeline|PointLightPipeline|RopePipeline) = require\([^)]*\);|\[ CONST\.(ROPE_PIPELINE, RopePipeline|LIGHT_PIPELINE, LightPipeline|POINTLIGHT_PIPELINE, PointLightPipeline) \],)\s*$/gm;
const BITMAPMASK_DROP_RE = /^\s*(var BitmapMaskPipeline = require\([^)]*\);|\[ CONST\.BITMAPMASK_PIPELINE, BitmapMaskPipeline \],)\s*$/gm;
function phaserCustomBuild(): Plugin {
  const entry = fileURLToPath(new URL('./phaser-custom/phaser-custom.js', import.meta.url));
  const flagRe = new RegExp(`typeof (${Object.keys(PHASER_FLAGS).join('|')})\\b`, 'g');
  const SRC = '/node_modules/phaser/src/';
  const rel = (id: string): string | null => { const f = id.replace(/\\/g, '/'); const i = f.indexOf(SRC); return i < 0 ? null : f.slice(i + SRC.length); };
  return {
    name: 'mt-phaser-custom-build',
    apply: 'build',
    enforce: 'pre',
    resolveId(source) {
      if (source === 'phaser') return entry;
      return null;
    },
    load(id) {
      const r = rel(id);
      return r && r in PHASER_STUBS ? PHASER_STUBS[r]! : null;
    },
    transform(code, id) {
      const r = rel(id);
      if (r === null) return null;
      let out = code.replace(flagRe, (_m, k: string) => String(PHASER_FLAGS[k]));
      if (r === 'renderer/webgl/PipelineManager.js') {
        const n = out.match(PIPELINE_DROP_RE)?.length ?? 0;
        if (n !== 6) throw new Error('phaser-custom: PipelineManager 패턴 불일치(' + n + '/6). Phaser 버전 확인 필요');
        out = out.replace(PIPELINE_DROP_RE, '');
        // T-318: BitmapMask 파이프라인(마스크 미사용) 등록 제외. get()은 undefined → BITMAPMASK_PIPELINE = undefined(마스크를 안 쓰므로 참조 없음)
        const m = out.match(BITMAPMASK_DROP_RE)?.length ?? 0;
        if (m !== 2) throw new Error('phaser-custom: BitmapMask 패턴 불일치(' + m + '/2). Phaser 버전 확인 필요');
        out = out.replace(BITMAPMASK_DROP_RE, '');
      }
      return { code: out, map: null };
    },
  };
}

// art/palette.json(아트 소유, 읽기 전용)을 import하므로 개발 서버가 game/ 밖 한 단계 위 폴더를 읽을 수 있게 함
const PROJECT_ROOT = fileURLToPath(new URL('..', import.meta.url));
const DATA_DIR = fileURLToPath(new URL('./data/', import.meta.url)).replace(/\\/g, '/');

// 앱인토스 WebView는 번들을 상대 경로로 서빙하므로 base는 './'.
// (추측: 공식 문서 미확인. ait build는 webBundleDir(dist)를 그대로 패킹함 — CLI 3.10.0 소스로 확인)
/**
 * T-140: game/data/*.json의 사람용 메모 키(`_`로 시작: _designNote·_comment·_deprecated 등, data-schema §0 '런타임은 무시')를
 * 번들에서 뺀다(약 37KB). 원본 데이터(기획 소유)는 그대로이고, 런타임은 원래 이 키들을 읽지 않는다.
 * 개발 서버에도 같이 적용해 개발·빌드 동작을 같게 둔다.
 */
/**
 * T-343: cinematics.json 빌드 축소(동작 불변). 파서 기본값과 같은 값만 뺀다(src/content/cinematics.ts parseVariants):
 * atSec = 앞 컷 durSec 누적과 같을 때, fullSec = 컷 길이 합과 같을 때, scene 'card'·durSec 1·anim 'idle_down'·group = id(모두 파서 기본값).
 * 런타임 미사용 skip.tapAnywhere·pick.hash·goalBoard.noReward(검사기 전용)도 뺀다. 원본 데이터는 그대로
 */
function slimCinematics(data: Record<string, unknown>): void {
  type C = Record<string, unknown> & { durSec?: number; actors?: Record<string, unknown>[] };
  const eq = (a: number, b: number) => Math.abs(a - b) < 1e-6;
  for (const slot of ['intro', 'outro']) {
    for (const v of (data[slot] ?? []) as (Record<string, unknown> & { cuts?: C[] })[]) {
      const cuts = v.cuts ?? [];
      let acc = 0;
      const atOk = cuts.every((c) => { const ok = typeof c['atSec'] === 'number' && eq(c['atSec'] as number, acc); acc += Math.max(0, c.durSec ?? 1); return ok; });
      if (atOk) for (const c of cuts) delete c['atSec'];
      if (typeof v['fullSec'] === 'number' && eq(v['fullSec'] as number, acc)) delete v['fullSec'];
      if (v['group'] === v['id']) delete v['group'];
      for (const c of cuts) {
        if (c['scene'] === 'card') delete c['scene'];
        if (c.durSec === 1) delete c['durSec'];
        for (const a of c.actors ?? []) if (a['anim'] === 'idle_down') delete a['anim'];
      }
    }
  }
  // 파서 기본값과 같은 설정값(cinematicsOf·goalBoardOf·goals 기본값)
  const dropIf = (o: unknown, k: string, v: unknown) => { const r = o as Record<string, unknown> | undefined; if (r && r[k] === v) delete r[k]; };
  const gb = data['goalBoard'] as Record<string, unknown> | undefined;
  dropIf(data['skip'], 'ignoreFirstSec', 0.2); dropIf(data['fatigue'], 'shortSec', 1.2); dropIf(data['fatigue'], 'noRepeatPrevDay', true); dropIf(data['fatigue'], 'settingDefault', 'full');
  dropIf(data['pick'], 'seedFormat', 'cine-{slot}-{day}'); dropIf(gb, 'maxGoals', 3); dropIf(gb, 'offSec', 0.8);
  dropIf(gb?.['timing'], 'popStepSec', 0.1); dropIf(gb?.['timing'], 'stampStepSec', 0.12); dropIf(gb?.['shortSec'], 'intro', 1.4); dropIf(gb?.['shortSec'], 'outro', 1.5);
  delete (data['skip'] as Record<string, unknown> | undefined)?.['tapAnywhere'];
  delete (data['pick'] as Record<string, unknown> | undefined)?.['hash'];
  delete (data['goalBoard'] as Record<string, unknown> | undefined)?.['noReward'];
}

function stripDataMemos(): Plugin {
  const strip = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(strip);
    if (v && typeof v === 'object') {
      const o: Record<string, unknown> = {};
      for (const [k, x] of Object.entries(v as Record<string, unknown>)) if (!k.startsWith('_')) o[k] = strip(x);
      return o;
    }
    return v;
  };
  /**
   * T-145(D-082): v3 테이블(missions·layout)의 stringsKo(strings.ko.json 병합 대기 문구)는 strings.ko.json으로 옮기고(같은 키는 strings.ko 우선)
   * 원래 테이블에서는 지운다. 기획 원본 파일은 그대로다.
   */
  const STRINGS_SOURCES = ['missions.json', 'layout.json'];
  /** v3 테이블의 설명 문장 키(런타임 미사용) 제거: 모든 깊이 */
  const stripKeys = (v: unknown, keys: readonly string[]): void => {
    if (Array.isArray(v)) { for (const x of v) stripKeys(x, keys); return; }
    if (v && typeof v === 'object') for (const k of Object.keys(v)) { if (keys.includes(k)) delete (v as Record<string, unknown>)[k]; else stripKeys((v as Record<string, unknown>)[k], keys); }
  };
  const pendingStrings = (): Record<string, unknown> => {
    const out: Record<string, unknown> = {};
    for (const f of STRINGS_SOURCES) {
      try {
        const sk = (JSON.parse(readFileSync(DATA_DIR + f, 'utf8')) as { stringsKo?: Record<string, unknown> }).stringsKo ?? {};
        for (const [k, v] of Object.entries(sk)) if (!k.startsWith('_')) out[k] = v;
      } catch { /* 파일 없음 */ }
    }
    return out;
  };
  // T-357: 디버그 쿼리가 꺼진 출시 빌드(vite build, VITE_DEBUG_QUERY 없음)인지. 개발 서버·미리보기 빌드는 ?pacing 강제가 살아 있으므로 false
  let releaseBuild = false;
  return {
    name: 'mt-strip-data-memos',
    enforce: 'pre',
    configResolved(c) { releaseBuild = c.command === 'build' && process.env['VITE_DEBUG_QUERY'] !== '1'; },
    transform(code, id) {
      const file = (id.split('?')[0] ?? '').replace(/\\/g, '/');
      if (!file.startsWith(DATA_DIR) || !file.endsWith('.json')) return null;
      const name = file.slice(DATA_DIR.length);
      const data = strip(JSON.parse(code)) as Record<string, unknown>;
      if (V3_PROSE_TABLES.includes(name)) stripKeys(data, V3_PROSE_KEYS);
      if (STRINGS_SOURCES.includes(name)) delete data['stringsKo'];
      // T-340: moments의 QA 기준표(targets)·새 효과음 메모(newSfx)는 런타임 미사용(사양 §8·§9 참고용)
      if (name === 'moments.json') { delete data['targets']; delete data['newSfx']; }
      if (name === 'cinematics.json') slimCinematics(data);
      // T-343: 코드가 읽지 않는 설명 문장·QA 참고값(경로 확인: src 전체에서 키 이름 참조 0, 해시 대상 아님)
      if (name === 'rules.json') { const t = (data['talk'] ?? {}) as Record<string, unknown>; delete t['catchRadiusRule']; delete t['releaseSecRule']; for (const st of ((data['threat'] as { stages?: Record<string, unknown>[] } | undefined)?.stages ?? [])) delete st['offScreen']; }
      if (name === 'maps.json') for (const m of ((data['maps'] ?? []) as (Record<string, unknown> & { playerRoutes?: Record<string, unknown>[] })[])) { delete m['measuredPathsTiles']; for (const r of m.playerRoutes ?? []) delete r['risk']; }
      if (name === 'rules.json') { const vc = (data['visualCues'] ?? {}) as Record<string, Record<string, unknown>>; delete vc['dangerBorder']?.['byStage']; delete vc['missionChipDone']; delete ((data['characters'] as Record<string, Record<string, unknown>> | undefined)?.['casting'])?.['balance']; }
      if (name === 'npcs.json') for (const n of ((data['npcs'] ?? []) as Record<string, unknown>[])) delete n['inspection'];
      if (name === 'interrupts.json') for (const it of ((data['interrupts'] ?? []) as { effect?: { facilityStop?: { scheduleGuard?: Record<string, unknown> } } }[])) delete it.effect?.facilityStop?.scheduleGuard?.['latestAtSec'];
      if (name === 'live.json') delete (data['friendSnitch'] as Record<string, unknown> | undefined)?.['qaTargets'];
      if (name === 'days.json') { const g = (data['generator'] ?? {}) as Record<string, Record<string, unknown>>; for (const k of ['rankFormula', 'difficultyT']) delete g[k]; delete g['dayInterrupts']?.['hrAttendance']; delete g['leaveInterrupts']?.['exitHook']; delete g['promotion']?.['ifShort']; delete g['promotion']?.['dayUnlock']; }
      // T-354: 런타임 미사용 필드(src 전체 키 이름 참조 0 확인). days = pacing QA 기준표·설명용 필드·예상 시간, progressUi 설명 필드,
      // interrupts[].counters(플레이어 대응 설명), ranks promotionTitleKey, events/missions failReactionKeys, strings copyRules 중 코드가 안 읽는 규칙
      if (name === 'days.json') {
        const pc = (data['pacing'] ?? {}) as Record<string, unknown>;
        delete pc['targets']; delete pc['earlyAssist'];
        // T-357: 출시 빌드 + pacing.enabled false면 곡선·덮어쓰기는 읽히지 않음(pacingOn = 데이터 또는 ?pacing 강제, 출시 빌드는 강제 불가) → 빼도 동작 같음.
        // pacing을 켜면 자동으로 다시 들어감(그때 용량 +약 4.6KB)
        if (releaseBuild && pc['enabled'] !== true) for (const k of ['authoredOverrides', 'ao', 'ceoRank', 'dayPhaseSec']) delete pc[k];
        for (const o of Object.values((pc['authoredOverrides'] ?? {}) as Record<string, Record<string, unknown>>)) { delete o['contentFromDay']; delete o['expectedDurationSec']; }
        for (const d of (data['authoredDays'] ?? []) as Record<string, unknown>[]) delete d['expectedDurationSec'];
        const pu = ((data['stages'] ?? {}) as Record<string, Record<string, unknown>>)['progressUi'];
        if (pu) { delete pu['segments']; delete pu['milestones']; for (const k of ['hud', 'title']) delete (pu[k] as Record<string, unknown> | undefined)?.['style']; }
      }
      if (name === 'interrupts.json') for (const it of (data['interrupts'] ?? []) as Record<string, unknown>[]) delete it['counters'];
      if (name === 'ranks.json') for (const r of (data['ranks'] ?? []) as Record<string, unknown>[]) { delete r['promotionTitleKey']; delete r['contentTier']; delete r['maxStars']; }
      if (name === 'npcs.json') for (const n of (data['npcs'] ?? []) as Record<string, unknown>[]) delete n['codexKey'];
      if (name === 'bosses.json') for (const b of (data['bosses'] ?? []) as Record<string, unknown>[]) { delete b['codexKey']; delete b['unlockRank']; }
      if (name === 'interrupts.json') for (const it of (data['interrupts'] ?? []) as Record<string, unknown>[]) { delete it['mvp']; delete (it['trigger'] as Record<string, unknown> | undefined)?.['dayAtSec']; }
      if (name === 'events.json') for (const e of (data['events'] ?? []) as Record<string, unknown>[]) { delete e['unlockRank']; delete e['isFinale']; }
      if (name === 'maps.json') for (const m of (data['maps'] ?? []) as { coverSpots?: Record<string, unknown>[] }[]) for (const c of m.coverSpots ?? []) delete c['hidesFrom'];
      if (name === 'ads.json') {
        delete ((data['iap'] as Record<string, Record<string, unknown>> | undefined)?.['remove_ads'])?.['restoreKeys'];
        for (const pl of (((data['rewarded'] as Record<string, unknown> | undefined)?.['placements'] ?? []) as Record<string, unknown>[])) delete pl['onAdUnavailable'];
      }
      if (name === 'events.json' || name === 'missions.json') {
        const walk = (o: unknown): void => { if (Array.isArray(o)) o.forEach(walk); else if (o && typeof o === 'object') { delete (o as Record<string, unknown>)['failReactionKeys']; Object.values(o).forEach(walk); } };
        walk(data);
      }
      if (name === 'strings.ko.json') {
        // 코드가 읽는 것: copyRules.dataPlaceholders.keys, supersededKeys.keys, shareCard(forbiddenVars·forbiddenLabelKeys·excludeEventIds·excludeReactionKeyPrefixes)
        const cr = (data['copyRules'] ?? {}) as Record<string, Record<string, unknown> | undefined>;
        data['copyRules'] = {
          ...(cr['dataPlaceholders'] ? { dataPlaceholders: { keys: cr['dataPlaceholders']['keys'] } } : {}),
          ...(cr['supersededKeys'] ? { supersededKeys: { keys: cr['supersededKeys']['keys'] } } : {}),
          ...(cr['shareCard'] ? { shareCard: cr['shareCard'] } : {}),
        };
      }
      if (name === 'strings.ko.json') {
        const base = (data['strings'] ?? {}) as Record<string, unknown>;
        data['strings'] = { ...pendingStrings(), ...base };
        for (const f of STRINGS_SOURCES) this.addWatchFile(DATA_DIR + f);
      }
      return { code: JSON.stringify(data), map: null };
    },
  };
}

/**
 * T-340: audio-manifest.json(사운드 담당 원본)을 빌드 번들에서만 런타임이 읽는 필드로 줄인다(원본 파일은 그대로).
 * src/audio/audio.ts가 읽는 것: sfx[].key·files·loop, aliases[].key·of·rate·volume·loop, bgm.<id>.stems(key·files)·stages(수치)·hysteresis.downgradeDelaySec.
 * 설명 필드(_doc·play·note·dataRefs·visual·category·durationSec·when 등)만 빠지므로 재생 동작은 같다.
 */
function trimAudioManifest(): Plugin {
  const pick = (o: Record<string, unknown>, keys: readonly string[]) => Object.fromEntries(keys.filter((k) => k in o).map((k) => [k, o[k]]));
  const STAGE = ['rate', 'mainVol', 'tensionVol', 'rampSec', 'stop', 'fadeOutSec', 'resumeFadeInSec', 'resumeStage'];
  return {
    name: 'mt-trim-audio-manifest',
    apply: 'build',
    enforce: 'pre',
    transform(code, id) {
      if (!(id.split('?')[0] ?? '').replace(/\\/g, '/').endsWith('/assets/audio/audio-manifest.json')) return null;
      const m = JSON.parse(code) as { sfx?: Record<string, unknown>[]; aliases?: Record<string, unknown>[]; bgm?: Record<string, Record<string, unknown>> };
      const bgm: Record<string, unknown> = {};
      for (const [id2, b] of Object.entries(m.bgm ?? {})) {
        const stems = Object.fromEntries(Object.entries((b['stems'] ?? {}) as Record<string, Record<string, unknown>>).map(([k, v]) => [k, pick(v, ['key', 'files'])]));
        const stages = Object.fromEntries(Object.entries((b['stages'] ?? {}) as Record<string, unknown>).filter(([k, v]) => !k.startsWith('_') && v && typeof v === 'object').map(([k, v]) => [k, pick(v as Record<string, unknown>, STAGE)]));
        const hy = b['hysteresis'] as Record<string, unknown> | undefined;
        bgm[id2] = { stems, stages, ...(hy ? { hysteresis: pick(hy, ['downgradeDelaySec']) } : {}) };
      }
      const out = { sfx: (m.sfx ?? []).map((x) => pick(x, ['key', 'files', 'loop'])), aliases: (m.aliases ?? []).map((x) => pick(x, ['key', 'of', 'rate', 'volume', 'loop'])), bgm };
      return { code: JSON.stringify(out), map: null };
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [phaserCustomBuild(), stripDataMemos(), trimAudioManifest(), spritePack(), minifyJsonAssets()],
  build: {
    outDir: 'dist',
    target: 'es2020',
    // T-281: dist 전체 2,000,000B 안(Toss 번들 상한 미확정). esbuild 대신 terser 2회 압축(전역 이름 보존·안전 옵션만, 동작 불변)
    minify: 'terser',
    terserOptions: { ecma: 2020, module: true, compress: { passes: 3 }, format: { comments: false } },
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 1600,
    rollupOptions: {
      output: {
        // Phaser를 별도 청크로 분리해 게임 코드 변경 시 캐시 재사용
        manualChunks: { phaser: ['phaser'] },
      },
    },
  },
  server: { port: 5173, fs: { allow: [PROJECT_ROOT] } },
});
