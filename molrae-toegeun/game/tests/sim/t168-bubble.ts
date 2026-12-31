/// <reference types="node" />
/** T-168 브라우저 장면 선정: 앉은 채로 아이콘 말풍선(순회 출발·say)이 나오는 스텝 찾기. bash tests/run-t168.sh bubble <일차> [시드] */
import { DaySim } from '../../src/core';
import { CAMERA_VIEW } from '../../src/config/display';
import { contentV3, loadTables } from '../lib/t141content';
const T = loadTables('data');
const day = Number(process.argv[2] ?? 79), seed = process.argv[3];
const sim = new DaySim(contentV3(T, day), { view: CAMERA_VIEW }, seed);
for (let i = 0; i < 60 * 120 && sim.phase !== 'ended'; i++) {
  if (sim.qteActive && sim.qte!.phase === 'window') sim.tapAction(0.1);
  sim.step();
  for (const e of sim.drainEvents() as unknown as Record<string, unknown>[]) if ((e['type'] === 'tour' && e['stage'] === 'stand') || e['type'] === 'say' || e['type'] === 'tourEndTell') console.log(`step ${i + 1}`, JSON.stringify(e));
  sim.drainFloorEvents();
}
