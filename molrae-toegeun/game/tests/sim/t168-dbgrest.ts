/// <reference types="node" />
/** T-168 재현(BUG): 화장실 휴식 중 패드 → 행동이 안 끝난 채 걸어 나감. bash tests/run-t168.sh dbgrest [일차=2] [휴식 중 누르는 시각=1.0] */
import { DaySim, PadPilot } from '../../src/core';
import { CAMERA_VIEW } from '../../src/config/display';
import { contentV3, loadTables } from '../lib/t141content';
const T = loadTables('data');
const day = Number(process.argv[2] ?? 2), at = Number(process.argv[3] ?? 1.0);
const sim = new DaySim(contentV3(T, day), { view: CAMERA_VIEW }, 'qa168-rules');
const H = 1 / 60;
const st = (s = '') => { const p = sim.floor.player; console.log(`${sim.time.toFixed(2)}s ${s} tile=(${p.tile.x},${p.tile.y}) mode=${p.mode} activity=${sim.activity ? sim.activityView()?.kind : '-'} posture=${sim.posture} padLocked=${sim.padLocked} 의심=${sim.suspicion.toFixed(3)} 버튼=${sim.actionState().kind} 상태=${sim.missions.find((m) => m.def.mechanic === 'trip_safe_zone')?.state}`); };
const evs: string[] = [];
const stepE = () => { sim.step(); for (const e of sim.drainEvents()) if (/mission/.test(e.type)) evs.push(`${e.t.toFixed(2)} ${e.type} ${JSON.stringify(e).slice(0, 80)}`); sim.drainFloorEvents(); };
while (!(sim.phase === 'day' && sim.missions.some((m) => m.def.mechanic === 'trip_safe_zone' && m.state === 'open'))) stepE();
const m = sim.missions.find((x) => x.def.mechanic === 'trip_safe_zone')!;
const pp = new PadPilot(sim); pp.goTo(sim.missionStartTile(m));
while (!sim.activity) { pp.drive(); stepE(); }
pp.stop();
st('화장실 시작');
for (let i = 0; i < Math.round(at / H); i++) stepE();
st('휴식 중');
pp.goTo(sim.content.playerSeat);
for (let i = 0; i < Math.round(6 / H) && !pp.arrived; i++) { pp.drive(); stepE(); if (i % 30 === 0) st('패드로 자리 쪽'); }
st('자리 도착?');
for (let i = 0; i < Math.round(30 / H) && sim.activity; i++) stepE();
st('30초 뒤');
console.log(evs.join('\n'));
