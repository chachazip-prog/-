"""몰래퇴근 학교편 하루 시험판 만들기. 원본(molrae-toegeun/)은 읽기만 하고, 복사본에만 덮어씀.
사용: python make.py <작업 폴더>   → <작업 폴더>/dist-s (여러 파일)"""
import json, os, re, shutil, subprocess, sys
from pathlib import Path
from art import art

HERE = Path(__file__).resolve().parent
SRC = HERE.parents[1] / 'molrae-toegeun'
OUT = Path(sys.argv[1]).resolve()
G = OUT / 'game'
KEEP = ['assets', 'data', 'src', 'public', 'scripts', 'phaser-custom', 'vendor', 'index.html', 'package.json', 'tsconfig.json', 'vite.config.ts', 'apps-in-toss.config.ts']
if G.exists():
    if not (G / '.school-copy').exists(): sys.exit(f'{G}: 내가 만든 복사본이 아니라 지우지 않음')
    shutil.rmtree(G)
G.mkdir(parents=True)
(G / '.school-copy').write_text('')
for k in KEEP:
    s = SRC / 'game' / k
    (shutil.copytree if s.is_dir() else shutil.copy)(s, G / k)
os.symlink(SRC / 'game/node_modules', G / 'node_modules')
for k in ('art', 'design'):
    if not (OUT / k).exists(): os.symlink(SRC / k, OUT / k)

W = json.loads((HERE / 'words.json').read_text())


def patch(f, *pairs):
    p = G / f; s = p.read_text()
    for a, b in pairs:
        if a not in s: sys.exit(f'{f}: 고칠 자리를 못 찾음: {a[:70]}')
        s = s.replace(a, b)
    p.write_text(s)


# 1) 문구
def swap(v):
    if isinstance(v, list): return [swap(x) for x in v]
    for a, b in W['swap']: v = v.replace(a, b)
    return v
p = G / 'data/strings.ko.json'; J = json.loads(p.read_text())
missing = [k for k in W['exact'] if k not in J['strings']]
if missing: sys.exit(f'없는 문구 열쇠: {missing}')
J['strings'] = {k: W['exact'].get(k, swap(v)) for k, v in J['strings'].items()}
p.write_text(json.dumps(J, ensure_ascii=False))
for f, pairs in W['code'].items(): patch(f, *pairs)

# 2) 교실 층: 옆 반(회의실 자리)·급식실 식탁, 칸막이 = 사물함, 조리사는 눈감아 줌
p = G / 'data/hide.json'; H = json.loads(p.read_text())
L = H['sections']['lobby'][0]['rows']; L[1] = '#...EEE...#'; L[2] = '#MM.eee.MM#'; L[3] = '#MM.....MM#'; L[6] = '#T.......T#'
H['sections']['rooms'][0]['rows'] = ['#####.#####', '#SSr#.gDDD#', '#rrr=.ghhh#', '#SSr#.=DDD#', '#rrr#.ghhh#', '#####.#####']
H['guardGaze'] = 0
p.write_text(json.dumps(H, ensure_ascii=False))

patch('src/ui/albumUi.ts', ('save: o.share.saveImage ?', 'save: LOGICAL_WIDTH < 0 && o.share.saveImage ?'))
patch('src/content/hideDay.ts', ('scale: 2.5, attempts: 3', 'scale: 2.5, attempts: 9'))

p = G / 'data/npcs.json'; N = json.loads(p.read_text())
for n in N['npcs']:
    if n['id'] == 'security_guard': n['sim']['cone']['range'] = 0
p.write_text(json.dumps(N, ensure_ascii=False))

# 끝 장면: 버스·집 대신 급식실
p = G / 'data/cinematics.json'; C = json.loads(p.read_text())
for o in C['outro']:
    for c in o['cuts']:
        if c.get('scene') == 'transit' and str(c.get('prop', '')).startswith(('bus', 'home')): c['scene'] = 'street'; c.pop('prop')
p.write_text(json.dumps(C, ensure_ascii=False))

# 3) 그림
art(SRC / 'game/assets/sprites', G / 'school-sprites')

# 4) 화면: 직급·일차·랭킹·초대·광고를 빼고, 급식실 달리기와 등수를 넣음
shutil.copy(HERE / 'race.ts', G / 'src/scenes/lunchRace.ts')
patch('src/render/tilemap.ts', ("          const deco = wallDecor.get(y * W + x);", "          if (southOpen && y > 8 && zoneOf(x, y + 1) === 'team') g = x < 5 ? 'tile2/wall_team2' : x === 6 ? 'tile2/wall_plaque_l' : x === 9 ? 'tile2/wall_plaque_r' : 'tile2/wall_plaque_m';\n          const deco = wallDecor.get(y * W + x);"))
patch('src/ui/hud.ts', ('const min = Math.floor(clockMin);', 'const min = Math.floor(clockMin < 1068 ? 690 + (clockMin - 540) * 50 / 528 : 740 + clockMin - 1068);'),
      ('if (bar && !bar.model.endless) {', 'if (bar && !bar.model.endless && bar.heightPx < 0) {'))
patch('src/scenes/CharSelectScene.ts', ('const steps = evo ? evo.previewRanks', 'const steps = evo && LOGICAL_WIDTH < 0 ? evo.previewRanks'), ('const big = evo && steps[0] ? evoTexture(this, `player_${v}`, evo, steps[0]) : null;', 'const l0 = evo ? evoLookOfRank(evo, evo.previewRanks[0]!) : undefined, big = evo && l0 ? evoTexture(this, `player_${v}`, evo, l0) : null;'))
patch('src/scenes/titleV4.ts',
      ("forced = Number(debugParam('day')) || 0;", 'forced = 2;'),
      ('const pu = f.stages ? progressUiOf(getDataTables()) : null;', 'const pu = null as ReturnType<typeof progressUiOf> | null;'),
      ("[rankName, prog].filter(Boolean).join(' · ')", "(prog + rankName ? '종 치면 급식실로 달려라!' : '')"),
      ('if (f.stages) { const ts = totalStars(p, V.stages); line2.push(`★ ${ts.have}`); }', "{ void totalStars; let b = 0; try { b = Number(localStorage.getItem('school.best')) || 0; } catch { /* 없음 */ } if (b) line2.push(`내 최고 ${b}등`); }"),
      ('if (f.stages && p.unlockedDay > V.stages', 'if (LOGICAL_WIDTH < 0 && p.unlockedDay > V.stages'), ('if (f.helper && getPlatform().share', 'if (LOGICAL_WIDTH < 0 && getPlatform().share'),
      ('if (f.leaderboard && lb.isSupported())', 'if (LOGICAL_WIDTH < 0 && lb.isSupported())'), ('const td = variant && todayOpen', 'const td = LOGICAL_WIDTH < 0 && variant && todayOpen'))
g = 'src/scenes/GameScene.ts'
s = (G / g).read_text()
a = s.index('      const adY = bottom + 20;', s.index('private showResultV4')); b = s.index('      // 패널 배경을 마지막 버튼 아래까지(BUG-069)', a)
s = s[:a] + """      const nav = bottom + 6;
      const rowBottom = (from: number) => Math.max(0, ...this.buttons.slice(from).map((x) => x.b.y + x.b.h));
      this.addButtonAt(22, nav, LOGICAL_WIDTH - 44, str.t('result.replay'), () => { void this.finishDay('replay'); });
      this.addButtonAt(22, rowBottom(0) + 6, LOGICAL_WIDTH - 44, '처음으로', () => { this.scene.start(SceneKey.Title, {}); });
""" + s[b:]
a = s.index("      // 보상형 버튼은 하나만", s.index('private showResultV4')); b = s.index('      void this.notifyDailyCap();', a)
s = s[:a] + s[b:]
s = s.replace('if (lp) lp.setSize(lp.width,', 'if (lp) lp.setX(14).setSize(LOGICAL_WIDTH - 28,')
(G / g).write_text(s)
patch(g,
      ("import Phaser from 'phaser';", "import Phaser from 'phaser';\nimport { LunchRace } from './lunchRace';"),
      ('  private cones!: Phaser.GameObjects.Graphics;', '  private cones!: Phaser.GameObjects.Graphics;\n  private race!: LunchRace;'),
      ('    audio.startBgm();\n', '    audio.startBgm();\n    this.race = new LunchRace(this, this.sim, this.offsetX);\n'),
      ('    this.syncView(dt);\n    // T-312', "    this.syncView(dt);\n    this.race.update(dt, this.overlay === 'none' && this.cine === null);\n    // T-312"),
      ("const full = [titleName ? ' ' : '', str.t(r.titleKey), gm", "const lr = r.outcome === 'caught' ? null : this.race.result;\n      const full = [titleName ? ' ' : '', lr ? `급식실 ${lr.rank}등!` : str.t(r.titleKey), lr ? `종 치고 ${lr.sec.toFixed(1)}초 · 내 최고 ${lr.best}등` : '', gm"),
      ("res.promotedTo ? '' : teaserLine(getDataTables(), this.day, str)]", "lr && lr.rank > 1 ? `${lr.rank - 1}명만 더 제치면 1등!` : lr ? '돈가스 제일 큰 걸로 받았다!' : '한 판 더 하면 되지!']"),
      ("str.t('result.salary', { n: this.salaryNow() })", "''"),
      ('if (share.saveImage) {\n      const save', 'if (LOGICAL_WIDTH < 0 && share.saveImage) {\n      const save'),
      ('const can = !this.practice && sim.canContinue', 'const can = this.day < 0 && !this.practice && sim.canContinue'),
      ('if (import.meta.env.DEV) (window as unknown as { __mtDay', 'if (import.meta.env.DEV || debugParam("bot")) (window as unknown as { __mtDay'))
if 'debugParam' not in s: sys.exit('debugParam 가져오기 필요')

env = {**os.environ, 'VITE_DEBUG_QUERY': '1', 'MT_SPRITE_DIR': str(G / 'school-sprites')}
run = lambda c: subprocess.run(c, cwd=G, env=env, check=True)
run(['npm', 'run', '-s', 'fonts'])
jobs = [subprocess.Popen(c, cwd=G, env=env) for c in (['npx', 'tsc', '--noEmit', '--noUnusedLocals', 'false'], ['npx', 'vite', 'build', '--outDir', 'dist-s', '--logLevel', 'error'])]
if any([j.wait() for j in jobs]): sys.exit('빌드 실패')
q = G / 'dist-s/index.html'; h = q.read_text()
h = re.sub(r'<title>.*?</title>', '<title>몰래급식 시험판</title><meta name="claude:search" content="학교 4교시를 배경으로 한 도트 눈치 게임 시험판. 선생님 시선을 피해 매점과 화장실에 다녀오고, 종이 치면 급식실로 달려 등수를 겨룬다.">', h, flags=re.S)
h = h.replace(', viewport-fit=cover', '')
q.write_text(h)
print('완료', G / 'dist-s')
