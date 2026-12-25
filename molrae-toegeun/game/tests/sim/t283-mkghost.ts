/// <reference types="node" />
/** T-283 브라우저 시험용: 14일차 칼퇴 경로(qa168-14-3 위장 봇)와 자리만 있는 경로(대체 유도)의 층 키·base64 경로를 JSON으로 출력 */
import { BOTS, loadTables, runDay } from '../lib/t283';
import { buildDayContent } from '../../src/content/buildDay';
import { createLevelProvider } from '../../src/content/levelProvider';
import { floorKeyForContent } from '../../src/social/floor';
import { socialConfig } from '../../src/social/config';
import { GhostRecorder, toBase64 } from '../../src/social/ghostPath';
import { snitchConfig, snitchRouteFor } from '../../src/live/snitch';
type O = Record<string, unknown>;
const T = loadTables('data');
const lv = T['live'] as O;
const TON = { ...T, social: { ...(T['social'] as O), enabled: true }, live: { ...lv, enabled: true, friendSnitch: { ...(lv['friendSnitch'] as O), enabled: true } } };
const rc = socialConfig(TON, true).ghost.rec;
const day = 14;
const c = buildDayContent(T, day, [], { levelProvider: createLevelProvider({ generate: true }), missionsV3: true, genderFacilities: true, playerVariant: 'm', tours: 'auto' });
const rec = new GhostRecorder(rc);
const r = runDay(c, BOTS['disguise']!, 'qa168-14-3', { maxSec: 260, onStep: (sim) => { if (sim.phase === 'day' || sim.phase === 'leave') rec.feed(sim.time, sim.floor.player.x, sim.floor.player.y, 'walk'); } });
const path = toBase64(rec.encode());
const seat = new GhostRecorder(rc); for (let t = 0; t <= 40; t += 0.1) seat.feed(t, c.playerSeat.x + 0.5, c.playerSeat.y + 0.5, 'sit');
const seatPath = toBase64(seat.encode());
const cfg = snitchConfig(TON);
console.log(JSON.stringify({ day, floorKey: floorKeyForContent(c, T), outcome: r.outcome, stars: r.stars, timeDs: Math.round(r.timeSec * 10), path, seatPath,
  route: snitchRouteFor(cfg, rc, c, path).stops, seatRoute: snitchRouteFor(cfg, rc, c, seatPath).def === null }));
