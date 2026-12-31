/**
 * 사운드 재생(Phaser 전역 SoundManager). game/assets/audio/audio-manifest.json 기준.
 * - 로드: 첫 터치 뒤(모바일 자동재생 정책, Phaser가 첫 입력에서 오디오 컨텍스트 unlock) AudioScene이 MP3(단일 포맷, D-063·D-065)로 지연 로드.
 *   초기 번들·첫 판 진입 시간에 포함되지 않음. 로드 전·실패 시 소리만 없고 게임은 그대로(시각 신호는 항상 표시, rules.visualCues.alwaysOn).
 * - BGM: 두 스템(main·tension) 동시 루프, 같은 rate. 단계(stages)마다 rampSec 선형 보간. freeze = 일시정지(위치 유지) 후 재개, stopped = 정지.
 * - 마스터 볼륨: sound-list.md 권장(BGM 0.6은 stages의 mainVol에 이미 반영, 효과음 1.0).
 */
import Phaser from 'phaser';
import manifestJson from '../../assets/audio/audio-manifest.json';
import type { DangerStage } from './dangerStage';

const urls = import.meta.glob('../../assets/audio/**/*.mp3', { query: '?url', import: 'default', eager: true }) as Record<string, string>;

interface AudioFiles { mp3?: string }
interface SfxEntry { key: string; files: AudioFiles; loop?: boolean }
interface StageParams { rate?: number; mainVol?: number; tensionVol?: number; rampSec?: number; stop?: boolean; fadeOutSec?: number; resumeFadeInSec?: number; resumeStage?: string }
/** T-147: 같은 파일을 rate·볼륨만 바꿔 재생하는 별칭(로드하지 않음, sound-list.md 1장) */
interface AliasEntry { key: string; of: string; rate?: number; volume?: number; loop?: boolean }
interface Manifest {
  sfx: SfxEntry[];
  aliases?: AliasEntry[];
  bgm: Record<string, { stems: Record<string, { key: string; files: AudioFiles }>; stages: Record<string, StageParams | string>; hysteresis?: { downgradeDelaySec?: number } }>;
}
const manifest = manifestJson as unknown as Manifest;
const BGM_ID = 'bgm_office';
const ALIASES = new Map((manifest.aliases ?? []).map((a) => [a.key, a]));
/** 같은 효과음 연타 중복 생략 간격(sound-list: 탭 60ms) */
const SFX_DEDUP_MS = 60;

function fileUrls(files: AudioFiles): string[] {
  const u = files.mp3 ? urls[`../../assets/audio/${files.mp3}`] : undefined;
  return u ? [u] : [];
}

export function bgmHysteresisSec(): number { return manifest.bgm[BGM_ID]?.hysteresis?.downgradeDelaySec ?? 1.5; }

/** 볼륨·속도를 바꿀 수 있는 사운드(WebAudio/HTML5 공통 메서드만) */
type Stem = Phaser.Sound.BaseSound & { setVolume(v: number): unknown; setRate(v: number): unknown };

class AudioController {
  private game: Phaser.Game | null = null;
  private loaded = false;
  private loading = false;
  private lastPlay = new Map<string, number>();
  private loops = new Map<string, Phaser.Sound.BaseSound>();
  private main: Stem | null = null;
  private tension: Stem | null = null;
  private stage: DangerStage | 'off' = 'off';
  private cur = { rate: 1, main: 0, tension: 0 };
  private from = { rate: 1, main: 0, tension: 0 };
  private to = { rate: 1, main: 0, tension: 0 };
  private rampT = 0;
  private rampDur = 0;
  private paused = false;
  private wantBgm = false;
  /** T-339 메인 스템 덕킹(이름별 상한, 가장 낮은 값이 적용). 긴장 스템·심장·효과음은 그대로 */
  private ducks = new Map<string, number>();
  private cap = { cur: 1, from: 1, to: 1, t: 0, dur: 0 };

  attach(game: Phaser.Game): void { this.game = game; }
  /** T-406 BGM 재생 속도 배율(마감 날 막판 1.08). startBgm에서 1로 */
  private rateMul = 1;
  setRateMul(r: number): void { this.rateMul = r; this.main?.setRate(this.cur.rate * r); this.tension?.setRate(this.cur.rate * r); }

  /** 첫 터치 뒤 호출(AudioScene). 로더는 그 씬 것을 쓴다 */
  load(scene: Phaser.Scene): void {
    if (this.loaded || this.loading) return;
    this.loading = true;
    for (const s of manifest.sfx) { const u = fileUrls(s.files); if (u.length) scene.load.audio(s.key, u); }
    for (const st of Object.values(manifest.bgm[BGM_ID]?.stems ?? {})) { const u = fileUrls(st.files); if (u.length) scene.load.audio(st.key, u); }
    scene.load.once(Phaser.Loader.Events.COMPLETE, () => {
      this.loaded = true; this.loading = false;
      if (this.wantBgm) this.startBgm();
    });
    scene.load.start();
  }

  setMuted(m: boolean): void { if (this.game) this.game.sound.mute = m; }

  private has(key: string): boolean { return !!this.game && this.loaded && this.game.cache.audio.exists(key); }

  sfx(key: string | undefined, volume = 1, pan = 0, rate = 1): void {
    if (!key) return;
    const alias = ALIASES.get(key);
    const src = alias ? alias.of : key;
    if (!this.has(src)) return;
    // 60ms 중복 생략은 요청 키(별칭 키) 기준
    const now = performance.now();
    if (now - (this.lastPlay.get(key) ?? -1e9) < SFX_DEDUP_MS) return;
    this.lastPlay.set(key, now);
    // T-228: 좌우 패닝(발소리). 0이면 기존과 같은 설정
    const pn = pan !== 0 ? { pan: Math.max(-1, Math.min(1, pan)) } : {};
    this.game!.sound.play(src, alias ? { rate: alias.rate ?? 1, volume: (alias.volume ?? 1) * volume, ...pn } : { volume, ...pn, ...(rate !== 1 ? { rate } : {}) });
  }

  /**
   * T-293 페이드 인 효과음(점프스케어 가드: 볼륨 0에서 fadeSec 동안 volume까지 선형). Phaser 사운드에 페이드가 없어 게임 step마다 볼륨을 올림
   */
  sfxFade(key: string | undefined, volume: number, fadeSec: number): void {
    if (!key) return;
    const alias = ALIASES.get(key);
    const src = alias ? alias.of : key;
    if (!this.has(src)) return;
    const g = this.game!;
    const target = (alias?.volume ?? 1) * volume;
    const snd = g.sound.add(src, { volume: 0, rate: alias?.rate ?? 1 }) as Phaser.Sound.BaseSound & { setVolume(v: number): unknown };
    snd.once('complete', () => snd.destroy());
    snd.play();
    const t0 = performance.now();
    const tick = (): void => {
      if (!snd.isPlaying) return;
      const k = fadeSec > 0 ? Math.min(1, (performance.now() - t0) / (fadeSec * 1000)) : 1;
      snd.setVolume(target * k);
      if (k < 1) g.events.once(Phaser.Core.Events.STEP, tick);
    };
    tick();
  }

  /** T-339: 새 키가 매니페스트에 있으면 그것, 없으면 대체 키(둘 다 없으면 null) */
  pick(newKey: string | null | undefined, fallback: string | null | undefined): string | null {
    if (newKey && this.knows(newKey)) return newKey;
    return fallback && this.knows(fallback) ? fallback : null;
  }

  /** T-339: 메인 스템 볼륨 상한(id별). sec 동안 선형으로 */
  duckMain(id: string, vol: number, sec: number): void { this.ducks.set(id, Math.max(0, vol)); this.rampCap(sec); }
  unduckMain(id: string, sec: number): void { if (this.ducks.delete(id)) this.rampCap(sec); }
  clearDucks(): void { this.ducks.clear(); this.cap = { cur: 1, from: 1, to: 1, t: 0, dur: 0 }; this.applyVol(); }
  private rampCap(sec: number): void {
    const to = Math.min(1, ...this.ducks.values());
    this.cap = { cur: this.cap.cur, from: this.cap.cur, to, t: 0, dur: Math.max(0.001, sec) };
  }
  private applyVol(): void {
    if (!this.main || !this.tension) return;
    this.main.setVolume(Math.min(this.cur.main, this.cap.cur)); this.tension.setVolume(this.cur.tension);
  }

  /** 매니페스트(파일 또는 별칭)에 있는 키인가 */
  knows(key: string): boolean { return ALIASES.has(key) || manifest.sfx.some((s) => s.key === key); }

  /** 루프 효과음 켜기/끄기(의심 루프·발소리). rate는 재생 속도 */
  loop(key: string, on: boolean, rate = 1): void {
    const s = this.loops.get(key);
    if (!on) { if (s) { s.stop(); s.destroy(); this.loops.delete(key); } return; }
    const alias = ALIASES.get(key);
    const src = alias ? alias.of : key;
    if (!this.has(src)) return;
    if (!s) { const n = this.game!.sound.add(src, { loop: true, rate: rate * (alias?.rate ?? 1), volume: alias?.volume ?? 1 }); n.play(); this.loops.set(key, n); }
    else (s as unknown as Stem).setRate(rate);
  }

  stopLoops(): void { for (const k of [...this.loops.keys()]) this.loop(k, false); }

  /** 판 시작: BGM 재생(로드 전이면 로드 완료 후 시작) */
  startBgm(): void {
    this.wantBgm = true;
    if (!this.game || !this.loaded) return;
    const stems = manifest.bgm[BGM_ID]?.stems;
    if (!stems?.['main'] || !stems['tension']) return;
    if (!this.main) {
      this.main = this.game.sound.add(stems['main'].key, { loop: true, volume: 0 }) as unknown as Stem;
      this.tension = this.game.sound.add(stems['tension'].key, { loop: true, volume: 0 }) as unknown as Stem;
    }
    if (!this.main!.isPlaying) { this.main!.play(); this.tension!.play(); }
    this.paused = false;
    this.stage = 'off';
    this.ducks.clear(); this.cap = { cur: 1, from: 1, to: 1, t: 0, dur: 0 }; this.setRateMul(1);
    this.setStage('calm');
  }

  stopBgm(): void {
    this.wantBgm = false;
    this.main?.stop(); this.tension?.stop();
    this.stage = 'off';
    this.stopLoops();
  }

  /** T-199 F3: BGM을 sec초 동안 줄여 정지(슬쩍 퇴근 성공음 앞). 이후 setStage('stopped')는 같은 단계라 무시됨 */
  fadeOutBgm(sec: number): void {
    if (!this.main || !this.tension) return;
    this.stage = 'stopped';
    this.from = { ...this.cur }; this.to = { rate: this.cur.rate, main: 0, tension: 0 };
    this.rampT = 0; this.rampDur = Math.max(0.001, sec);
  }

  private params(st: string): StageParams {
    const p = manifest.bgm[BGM_ID]?.stages[st];
    return typeof p === 'object' && p ? p : {};
  }

  setStage(st: DangerStage): void {
    if (st === this.stage || !this.main || !this.tension) { if (!this.main) this.stage = st; return; }
    const prev = this.stage;
    this.stage = st;
    const p = this.params(st);
    if (st === 'freeze' || st === 'stopped') {
      // 대표님 전조(BGM 정지, 위치 유지) / 적발·퇴근(정지)
      this.from = { ...this.cur }; this.to = { rate: this.cur.rate, main: 0, tension: 0 };
      this.rampT = 0; this.rampDur = Math.max(0.001, p.fadeOutSec ?? 0.05);
      return;
    }
    if (prev === 'freeze' && this.paused) {
      this.main.resume(); this.tension.resume(); this.paused = false;
      const fp = this.params('freeze');
      const rp = this.params(fp.resumeStage ?? 'calm');
      this.from = { rate: rp.rate ?? 1, main: 0, tension: 0 };
      this.to = { rate: p.rate ?? 1, main: p.mainVol ?? 0.6, tension: p.tensionVol ?? 0 };
      this.rampT = 0; this.rampDur = fp.resumeFadeInSec ?? 0.6;
      return;
    }
    if (prev === 'stopped') { if (!this.main.isPlaying) { this.main.play(); this.tension.play(); } }
    this.from = { ...this.cur };
    this.to = { rate: p.rate ?? 1, main: p.mainVol ?? 0.6, tension: p.tensionVol ?? 0 };
    this.rampT = 0; this.rampDur = p.rampSec ?? 0.5;
  }

  update(dt: number): void {
    if (!this.main || !this.tension) return;
    if (this.cap.dur > 0 && this.cap.t < this.cap.dur) {
      this.cap.t = Math.min(this.cap.dur, this.cap.t + dt);
      this.cap.cur = this.cap.from + (this.cap.to - this.cap.from) * (this.cap.t / this.cap.dur);
      this.applyVol();
    }
    if (this.rampDur > 0 && this.rampT < this.rampDur) {
      this.rampT = Math.min(this.rampDur, this.rampT + dt);
      const k = this.rampT / this.rampDur;
      this.cur = {
        rate: this.from.rate + (this.to.rate - this.from.rate) * k,
        main: this.from.main + (this.to.main - this.from.main) * k,
        tension: this.from.tension + (this.to.tension - this.from.tension) * k,
      };
      this.applyVol();
      this.main.setRate(this.cur.rate * this.rateMul); this.tension.setRate(this.cur.rate * this.rateMul);
      if (k >= 1 && (this.stage === 'freeze' || this.stage === 'stopped')) {
        if (this.stage === 'freeze') { this.main.pause(); this.tension.pause(); this.paused = true; }
        else { this.main.stop(); this.tension.stop(); }
      }
    }
  }
}

export const audio = new AudioController();
