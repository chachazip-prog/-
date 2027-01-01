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

# 2) 층: 수업 중인 교실(앞 = 칠판, 뒤 = 뒷문) + 오른쪽 복도. 담임은 칠판 앞에서만 움직임
p = G / 'data/hide.json'; H = json.loads(p.read_text())
L = H['sections']['lobby'][0]; L['rows'][1] = '#...EEE...#'; L['rows'][2] = '#MM.eee.MM#'; L['rows'][3] = '#MM.....MM#'; L['rows'][6] = '#T.......T#'
L['hide'] = [[2, 6], [7, 6]]
R = H['sections']['rooms'][0]
R['rows'] = ['########..#', '#rDDDrr#..#', '#rrrrrr=..#', '#rrrrrr#..#', '#rrrrrr#..#', '########..#']
R['spots'] = {'restroom_door': [7, 2], 'restroom_stall': [3, 2, 'up'], 'nap_chair': [6, 4, 'up'], 'meeting_door_w': [8, 3], 'meeting_door_n': [8, 0], 'meeting_door_s': [8, 5], 'meeting_inside': [9, 1, 'left']}
R['zones'] = [['restroom', 1, 1, 6, 4]]; R['hide'] = [[9, 1], [9, 4]]
M = H['sections']['team'][0]
M['rows'] = ['#......#..#', '#..D...#..#', '#......#..#', '#D.D.D.#..#', '#h.h.h.#..#', '#......#..#', '#D.D.D.#..#', '#h.@.h.#..#', '#......#..#', '#D.D.D.#..#', '#h.h.h.#..#', '#.C....=..#', '########..#']
M['spots'] = {'player_seat': [3, 7, 'up'], 'tl_seat': [3, 0, 'up'], 'tl_greet_spot': [4, 0, 'down'], 'snitch_seat': [5, 7, 'up'], 'accomplice_seat': [1, 10, 'up'], 'hr_inspect_spot': [2, 5, 'up'], 'ceo_greet_spot': [2, 5, 'up'], 'ceo_talk_spot': [4, 2, 'up'], 'snitch_report_spot': [4, 2, 'up']}
M['nodes'] = {'aisle': [2, 5], 'south': [2, 8]}; M['hide'] = [[6, 5], [6, 8], [4, 11], [1, 11], [9, 3], [9, 9]]
H['guardGaze'] = 0.4; H['rageSec']['2'] = 75; H['ramp']['sec'][1][1] = 115
p.write_text(json.dumps(H, ensure_ascii=False))
patch('src/content/hideDay.ts',
      ("{ id: 'corridor_mid', nameKey: 'zone.corridor_mid', rect: [5, rooms.y0, 1, 6] }, { id: 'team', rect: [1, team.y0, 9, 12] }", "{ id: 'corridor_mid', nameKey: 'zone.corridor_mid', rect: [8, rooms.y0, 2, 19] }, { id: 'team', rect: [1, team.y0, 6, 12] }"),
      # 담임: 판서(등 돌림) → 예고 → 돌아보기 → 칠판 앞에서 한두 걸음 옮겨 다시 판서
      ("const loop = [SEAT,", "const loop = LOOP_OLD ? [SEAT,"), ("stopId: 'habit_cup' }] : [])];", "stopId: 'habit_cup' }] : [])] : [3, 5, 2, 4, 1].map((x) => ({ ...SEAT, x, y: team.y0 }));"),
      ("const px = (p: Placed", "const LOOP_OLD = false as boolean;\nconst px = (p: Placed"),
      # 복도 당번 선생님: 급식실 앞 ↔ 매점 앞
      ("p_guard_gatehall: src('p_guard_gatehall').map((w, i) => { const [x, y] = at(lobby, lobby.s.guard![i % 3]!); return { ...w, x, y }; }),",
       "p_guard_gatehall: [[lobby.y0 + 6, 'down'], [rooms.y0 + 3, 'down'], [team.y0 + 6, 'down'], [pantry.y0, 'down'], [team.y0 + 6, 'up'], [rooms.y0 + 3, 'up']].map(([y, d]) => ({ x: 8, y, waitSec: 0.8, lookChance: 1, lookDirs: [d] })),"),
      ("coneActiveIn: ['walk', 'look'],", "coneActiveIn: ['look'],"), ("range: Math.round(r2('range') * 2) / 2 }", "range: 13, halfAngleDeg: today.w.half }"), ("lookSecRange: [1, r2('lookMax')]", "lookSecRange: [...today.w.look]"), ("gazeMultiplier: 1, speed", "gazeMultiplier: 0.7, speed"), ("idleSecRange: [r2('idleMin'), r2('idleMax')]", "idleSecRange: [...today.w.idle]"),
      ("tellSecRange: [0.8, 1]", "tellSecRange: [...today.w.tell]"), ("chance: r2('fake'), capChance: r2('fake')", "chance: today.w.fake, capChance: today.w.fake"),
      ("  const boss = (x: O): O => ({\n    ...x, sim: {", "  const boss = (x: O): O => ({\n    ...x, spriteKey: today.w.skin, variants: (x['variants'] as O[]).map((v) => ({ ...v, spriteKey: today.w.skin })), sim: {"),
      ("import { createRng } from '../core/rng';", "import { createRng } from '../core/rng';\nimport { today } from './quizData';"),
      # 음악 선생님은 피아노 앞에 앉아 있고, 나머지는 칠판 앞을 옮겨 다님
      ("[3, 5, 2, 4, 1].map(", "(today.w.kind === 'piano' ? [1, 1, 1] : [3, 5, 2, 4, 1]).map("))
patch('src/content/index.ts', ("const key = `${day}|${dev.key}", "const key = `${today.stage}|${day}|${dev.key}"), ("const cache = new Map<string, DayContent>();", "import { today } from './quizData';\nconst cache = new Map<string, DayContent>();"))
p = G / 'data/events.json'; E0 = json.loads(p.read_text())
for m in E0['events']:
    if m['id'] in ('coffee', 'restroom'): m['timeLimitSec'] = 60
p.write_text(json.dumps(E0, ensure_ascii=False))
p = G / 'data/rules.json'; R0 = json.loads(p.read_text()); R0['continueAd']['resumeSuspicion'] = 0.3; p.write_text(json.dumps(R0, ensure_ascii=False))

p = G / 'data/npcs.json'; N = json.loads(p.read_text())
for n in N['npcs']:
    if n['id'] == 'security_guard': n['sim']['cone'] = {'range': 4, 'halfAngleDeg': 30}; n['spriteKey'] = 'exec'; [v.update(spriteKey=f"exec_{v['id']}") for v in n['variants']]
p.write_text(json.dumps(N, ensure_ascii=False))

# 끝 장면: 버스·집 대신 급식실
p = G / 'data/cinematics.json'; C = json.loads(p.read_text())
for o in C['outro']:
    for c in o['cuts']:
        if c.get('scene') == 'transit' and str(c.get('prop', '')).startswith(('bus', 'home')): c['scene'] = 'street'; c.pop('prop')
    if len(o['cuts']) > 1: o['cuts'] = [c for c in o['cuts'] if c.get('scene') != 'transit']  # 회사 게이트 장면
p.write_text(json.dumps(C, ensure_ascii=False))

# 담임: 먼저 판서(등 돌림)하고, 다 쓰면 돌아봄. 원본의 '앉은 사람' 순서를 칠판 앞에서도 씀
patch('src/core/patrol.ts', ('    if (this.def.seated) {\n      // X1', '    if (this.def.seated || wp.useActorIdle) {\n      // X1'),
      ('if (this.def.seated && this.seatLookPending) { this.endSeatWait(rng); return; }', 'if (this.seatLookPending) { this.endSeatWait(rng); return; }'))
# 수업 중에는 교실 전체(칠판~뒷문)가 한 화면에 보이게 고정
patch('src/core/camera.ts', ('    // clampToMap: 지도', '    if (this.focusY > 13.4 && this.focusY < 26.2) t = 11.5 - this.view.insetTopTiles;\n    // clampToMap: 지도'))
patch('src/render/tilemap.ts', ("  lobby: 'tile/floor_lobby',", "  lobby: 'tile/floor_lobby',\n  corridor_mid: 'tile2/floor_team2_b',"))
patch('src/render/sprites.ts', ("security_guard: 'guard'", "security_guard: 'exec'"))

# 3) 그림
art(SRC / 'game/assets/sprites', G / 'school-sprites')

# 4) 화면: 직급·일차·랭킹·초대·광고를 빼고, 급식실 달리기와 등수를 넣음
shutil.copy(HERE / 'race.ts', G / 'src/scenes/lunchRace.ts')
for f in ('mash.ts', 'classLook.ts', 'errand.ts', 'tune.ts', 'rooms.ts'): shutil.copy(HERE / f, G / 'src/scenes' / f)
# 급식실 문 = 게이트 대신 선생님 퀴즈. 메뉴는 판마다 바뀜(글 속 '돈가스'를 오늘 메뉴로)
shutil.copy(HERE / 'quiz.ts', G / 'src/scenes/quiz.ts'); shutil.copy(HERE / 'quizData.ts', G / 'src/content/quizData.ts')
patch('src/scenes/thumbFx.ts', ("show = !busy && sim.phase !== 'ended'", "show = !busy && sim.phase !== 'ended' && !(sim.phase === 'leave' && (sim.leaveStage === 'walk' || !sim.playerAtSeat))"))
patch('src/ui/hud.ts', ("(sim.leaveStage === 'pack' || sim.leaveStage === 'gate')", "sim.leaveStage === 'pack'"), ("else if (sim.phase === 'leave' && sim.leaveStage === 'gate') {", "else if (sim.phase === 'leave' && sim.leaveStage === 'gate' && y0 < 0) {"))
# 매점·방송실: 카드 화면(errand.ts)이 끝낼 때까지 진행 중
patch('src/core/day/daySim.ts', ("    const fx = m === this.joinedMission ? m.def.accompliceEffect : undefined;", "    if (m.def.id === 'coffee' || m.def.id === 'restroom') { const job = (this.errandJob = { id: m.def.id, done: false }); return { mechanic: m.def.mechanic, posture: m.def.id === 'restroom' ? 'safe' : 'activity', activityScale: 1, tick: () => (job.done ? 'success' : 'running'), tap: () => 'running', view: () => ({ kind: 'fetch', progress: 0, total: 1, paused: false }) }; }\n    const fx = m === this.joinedMission ? m.def.accompliceEffect : undefined;"),
      ("  private makeActivity(", "  private errandJob: { id: string; done: boolean } | null = null;\n  /** 학교편: 지금 하는 심부름 */\n  get errand(): { id: string; done: boolean } | null { return this.activity && this.errandJob && this.activeMission?.def.id === this.errandJob.id ? this.errandJob : null; }\n  finished(id: string): boolean { return this.missions.some((m) => m.def.id === id && m.state === 'done'); }\n  private makeActivity("))
patch('src/core/day/daySim.ts', ('  private gateTap(): void {\n', '''  private quizOk = false;
  /** 학교편: 퀴즈 정답 = 문 통과 */
  quizPass(): void { this.quizOk = true; this.gateMarker = this.content.leave.gate.windowCenter ?? 0.5; this.gateTap(); }
  private gateTap(): void {
    if (!this.quizOk) return;
'''))
patch('src/content/strings.ts', ('  t(key: string, vars', '  t(key: string, vars?: Vars, variant = 0): string { return this.t0(key, vars, variant).split("돈가스").join(today.menu).split("담임 선생님").join(`${today.w.subject} 선생님`); }\n  private t0(key: string, vars'))
q = G / 'src/content/strings.ts'; q.write_text("import { today } from './quizData';\n" + q.read_text())
patch('src/render/tilemap.ts', ("objects.push({ frame: i % 2 === 0 ? 'furn/gate_l' : 'furn/gate_r',", "if (i !== 1) objects.push({ frame: i === 0 ? 'furn/gate_l' : 'furn/gate_r',"))
patch('src/render/tilemap.ts', ("          const deco = wallDecor.get(y * W + x);", "          if (southOpen && y > 8 && zoneOf(x, y + 1) === 'team') g = x === 1 ? 'tile2/wall_plaque_l' : x === 6 ? 'tile2/wall_plaque_r' : 'tile2/wall_plaque_m';\n          const deco = wallDecor.get(y * W + x);"))
patch('src/render/tilemap.ts', ("const frame = south === 'tl_seat' ||", "const frame = spotAt(x, y - 1) === 'tl_seat' || south === 'tl_seat' ||"))
patch('src/ui/hud.ts', ('const min = Math.floor(clockMin);', 'const min = Math.floor(clockMin < 1068 ? 690 + (clockMin - 540) * 50 / 528 : 740 + clockMin - 1068);'),
      ('if (bar && !bar.model.endless) {', 'if (bar && !bar.model.endless && bar.heightPx < 0) {'))
patch('src/scenes/CharSelectScene.ts', ('const steps = evo ? evo.previewRanks', 'const steps = evo && LOGICAL_WIDTH < 0 ? evo.previewRanks'), ('const big = evo && steps[0] ? evoTexture(this, `player_${v}`, evo, steps[0]) : null;', 'const l0 = evo ? evoLookOfRank(evo, evo.previewRanks[0]!) : undefined, big = evo && l0 ? evoTexture(this, `player_${v}`, evo, l0) : null;'))
patch('src/scenes/titleV4.ts',
      ("import Phaser from 'phaser';", "import Phaser from 'phaser';\nimport { rec, today, WEEK } from '../content/quizData';"),
      ("str.t('stage.go', { n: day })", "`${today.w.day}요일 ${today.w.subject} 시작`"),
      # 요일표: 눌러서 고름. 메달 = 그 요일 최고 등수, 목·금은 준비 중
      ("    // 보조 버튼: 출근부", """    ['월', '화', '수', '목', '금'].forEach((d, i) => {
      const w = 30, x = 10 + i * 32.5, y = 246, h = 40, c = WEEK[i], open = !!c && i <= today.open, sel = i === today.stage, b = rec.get(`best${i}`), t = scene.add.graphics().setDepth(10);
      t.fillStyle(open ? ink : 0xaab2c8, 1).fillRect(x + 1, y, w - 2, h).fillRect(x, y + 1, w, h - 2).fillStyle(sel ? 0xfff0a8 : open ? 0xffffff : 0xdfe4f0, 1).fillRect(x + 1, y + 1, w - 2, h - 2);
      const put = (s: string, yy: number, co: number): void => { placeText(addPixelText(scene, 0, 0, s, { role: 'label', color: co }).setDepth(11), x + w / 2, yy, 0.5, 0.5); };
      put(d, y + 9, open ? ink : color('mid'));
      if (open && b && b <= 3) { t.fillStyle(ink, 1).fillCircle(x + w / 2, y + 27, 9).fillStyle([0xffd21f, 0xcfd7ea, 0xe0975a][b - 1]!, 1).fillCircle(x + w / 2, y + 27, 8); put(String(b), y + 27, ink); }
      else put(open ? (b ? `${b}등` : c!.subject) : c ? '잠김' : '준비중', y + 27, open ? color('dark') : color('mid'));
      if (open) buttons.push({ b: { contains: (px: number, py: number) => px >= x - 1 && px <= x + w + 1 && py >= y && py <= y + h } as unknown as UiButton, act: () => { if (sel) return; today.pick(i); scene.scene.start(SceneKey.Title, {}); } });
    });
    // 보조 버튼: 출근부"""),
      ("forced = Number(debugParam('day')) || 0;", 'forced = 2;'),
      ('const pu = f.stages ? progressUiOf(getDataTables()) : null;', 'const pu = null as ReturnType<typeof progressUiOf> | null;'),
      ("[rankName, prog].filter(Boolean).join(' · ')", "(prog + rankName ? '종 치면 급식실로 달려라!' : '')"),
      ('if (f.stages) { const ts = totalStars(p, V.stages); line2.push(`★ ${ts.have}`); }', "{ void totalStars; line2.push(today.w.tip); }"),
      ('if (f.stages && p.unlockedDay > V.stages', 'if (LOGICAL_WIDTH < 0 && p.unlockedDay > V.stages'), ('if (f.helper && getPlatform().share', 'if (LOGICAL_WIDTH < 0 && getPlatform().share'),
      ('if (f.leaderboard && lb.isSupported())', 'if (LOGICAL_WIDTH < 0 && lb.isSupported())'), ('const td = variant && todayOpen', 'const td = LOGICAL_WIDTH < 0 && variant && todayOpen'))
g = 'src/scenes/GameScene.ts'
s = (G / g).read_text()
a = s.index('      const adY = bottom + 20;', s.index('private showResultV4')); b = s.index('      // 패널 배경을 마지막 버튼 아래까지(BUG-069)', a)
s = s[:a] + """      const nav = bottom + 6;
      const rowBottom = (from: number) => Math.max(0, ...this.buttons.slice(from).map((x) => x.b.y + x.b.h));
      const nx = lr ? WEEK[today.stage + 1] : undefined, half = Math.floor((LOGICAL_WIDTH - 50) / 2);
      if (nx) this.addButtonAt(22, nav, LOGICAL_WIDTH - 44, `${nx.day}요일 ${nx.subject} 시간으로`, () => { today.pick(today.stage + 1); void this.finishDay('replay'); });
      const ny = nx ? rowBottom(0) + 6 : nav;
      this.addButtonAt(22, ny, half, str.t('result.replay'), () => { void this.finishDay('replay'); });
      this.addButtonAt(28 + half, ny, half, '처음으로', () => { this.scene.start(SceneKey.Title, {}); });
""" + s[b:]
a = s.index("      // 보상형 버튼은 하나만", s.index('private showResultV4')); b = s.index('      void this.notifyDailyCap();', a)
s = s[:a] + s[b:]
s = s.replace('if (lp) lp.setSize(lp.width,', 'if (lp) lp.setX(14).setSize(LOGICAL_WIDTH - 28,')
(G / g).write_text(s)
patch(g,
      ("import Phaser from 'phaser';", "import Phaser from 'phaser';\nimport { LunchRace, RIVAL } from './lunchRace';\nimport { rollToday, today, WEEK } from '../content/quizData';"),
      ('  private cones!: Phaser.GameObjects.Graphics;', '  private cones!: Phaser.GameObjects.Graphics;\n  private race!: LunchRace;'),
      ('    audio.startBgm();\n', '    audio.startBgm();\n    rollToday();\n    this.race = new LunchRace(this, this.sim, this.offsetX);\n'),
      ('    this.syncView(dt);\n    // T-312', "    this.syncView(dt);\n    this.race.update(dt, this.overlay === 'none' && this.cine === null);\n    // T-312"),
      ("const full = [titleName ? ' ' : '', str.t(r.titleKey), gm", "const lr = r.outcome === 'caught' ? null : this.race.result;\n      const full = [titleName ? ' ' : '', lr ? `급식실 ${lr.rank}등!` : str.t(r.titleKey), lr ? `종 치고 ${lr.sec.toFixed(1)}초 · 내 최고 ${lr.best}등` : '', lr ? `${RIVAL}${lr.won ? '을 이겼다!' : '에게 졌다…'} (${lr.win}승 ${lr.lose}패)` : '', gm"),
      ("res.promotedTo ? '' : teaserLine(getDataTables(), this.day, str)]", "lr && WEEK[today.stage + 1] ? `내일은 ${WEEK[today.stage + 1]!.subject}! ${WEEK[today.stage + 1]!.tip}` : lr && lr.rank > 1 ? `${lr.rank - 1}명만 더 제치면 1등!` : lr ? `${today.menu} 제일 큰 걸로 받았다!` : '한 판 더 하면 되지!']"),
      ("    // ⓪ 엄지 버튼(T-463)", "    if (this.race.errand.tap(x, y) || this.race.quiz.tap(x, y) || this.race.mash.tap(x, y)) return;\n    // ⓪ 엄지 버튼(T-463)"),
      ("        this.showToast(str.t('hud.mission_done'));", "        this.showToast(e.id === 'coffee' ? '빵 힘 충전!' : e.id === 'restroom' ? '신청곡 예약 완료!' : str.t('hud.mission_done'));"),
      ("const hidden = sim.activity?.mechanic === 'trip_safe_zone';", "const hidden = false as boolean;"),
      # 들켜도 한 번은 칠판 문제로 봐줌. 맞히면 자리에서 이어서
      ("    if (this.modal) { this.modal.hit(pointer.x, pointer.y); return; }\n    // T-438", "    if (this.race.quiz.chancing) { this.race.quiz.tap(pointer.x, pointer.y); return; }\n    if (this.modal) { this.modal.hit(pointer.x, pointer.y); return; }\n    // T-438"),
      ("    // ⑥ 광고 미지원·하루 상한이면", "    if (sim.canContinue) {\n      this.clearOverlay(); this.overlay = 'busy';\n      const ok = await this.race.quiz.chance();\n      if (!this.scene.isActive()) return;\n      if (ok && sim.continueFromCheckpoint()) { this.overlay = 'none'; this.result = null; this.outroDone = false; return; }\n    }\n    // ⑥ 광고 미지원·하루 상한이면"),
      ("str.t('result.salary', { n: this.salaryNow() })", "''"),
      ('if (share.saveImage) {\n      const save', 'if (LOGICAL_WIDTH < 0 && share.saveImage) {\n      const save'),
      ('const can = !this.practice && sim.canContinue', 'const can = this.day < 0 && !this.practice && sim.canContinue'),
      ('if (import.meta.env.DEV) (window as unknown', 'if (import.meta.env.DEV || debugParam("bot")) (window as unknown'))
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
