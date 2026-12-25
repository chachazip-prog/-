/**
 * 세로 추적 카메라 모델 (순수 TS, 고정 스텝). 렌더링과 '화면 밖 판정'(X10, rules.offscreenWarning.offscreenSourceNoGain)이
 * 같은 값을 쓰도록 카메라 위치를 코어가 소유한다. 씬은 top을 그대로 스크롤 값으로 쓴다.
 *
 * maps.json camera: visibleAboveTiles / visibleBelowTiles / deadZoneTiles / lerpPerFrame / clampToMap.
 * - 초점(focusY)은 플레이어 발밑 y가 deadZone을 벗어난 만큼만 따라간다.
 * - 카메라 위쪽 끝 = focusY - visibleAboveTiles, 매 스텝 lerpPerFrame 비율로 목표에 다가간다(1/60초 스텝 기준).
 * - 보이는 지도 행 = [top + insetTop, top + viewHeight - insetBottom]. inset은 HUD가 가리는 행(표시 설정, config/display.ts)
 * - T-170 진행 방향 선행(control-dpad §2-3): 세로로 lookAheadAfterSec 넘게 걸으면 초점을 진행 방향으로 lookAheadTiles만큼
 *   lookAheadLerpPerFrame으로 천천히 옮기고, 멈추거나 가로로 걸으면 0으로 천천히 돌아온다. 화면 밖 판정도 이 카메라 그대로 쓴다.
 */
export interface CameraRules {
  readonly visibleAboveTiles: number;
  readonly visibleBelowTiles: number;
  readonly deadZoneTiles: number;
  readonly lerpPerFrame: number;
  readonly clampToMap: boolean;
  /** T-170 maps.camera.lookAheadTiles(없으면 0 = 선행 없음) */
  readonly lookAheadTiles?: number;
  readonly lookAheadAfterSec?: number;
  readonly lookAheadLerpPerFrame?: number;
}

export interface CameraView {
  /** 화면 전체 높이(타일) */
  readonly viewHeightTiles: number;
  /** 화면 위·아래를 HUD가 가리는 높이(타일). 이 영역의 인물은 '화면 밖' */
  readonly insetTopTiles: number;
  readonly insetBottomTiles: number;
  /** T-214 화면 폭(타일). 없으면 11.25(180px ÷ 16). 지도 폭이 이보다 넓을 때만 가로 추적 */
  readonly viewWidthTiles?: number;
}

/** T-214 화면 폭 기본값(세로 고정 180px ÷ 16px) */
export const DEFAULT_VIEW_WIDTH_TILES = 11.25;

export class CameraModel {
  focusY: number;
  top: number;
  /** 진행 방향 선행 오프셋(타일, 위 = 음수) */
  lookOffset = 0;
  private vertSec = 0;
  private vertDir: -1 | 0 | 1 = 0;

  /** T-214 가로 추적(지도 폭 > 화면 폭일 때만). left = 보이는 왼쪽 끝(타일) */
  left = 0;
  focusX = 0;
  private readonly viewW: number;
  private readonly scrollsX: boolean;

  constructor(private readonly rules: CameraRules, private readonly view: CameraView, private readonly mapHeight: number, playerY: number,
    private readonly mapWidth = 0, playerX = 0) {
    this.focusY = playerY;
    this.top = this.target();
    this.viewW = view.viewWidthTiles ?? DEFAULT_VIEW_WIDTH_TILES;
    this.scrollsX = mapWidth > this.viewW + 1e-9;
    this.focusX = playerX;
    this.left = this.targetX();
  }

  private targetX(): number {
    if (!this.scrollsX) return (this.mapWidth - this.viewW) / 2;
    return Math.min(Math.max(0, this.focusX - this.viewW / 2), this.mapWidth - this.viewW);
  }

  /** 가로로 스크롤하는 지도인가 */
  get scrollsHorizontally(): boolean { return this.scrollsX; }
  get visibleLeft(): number { return this.left; }
  get visibleRight(): number { return this.left + this.viewW; }

  private target(): number {
    let t = this.focusY + this.lookOffset - this.rules.visibleAboveTiles;
    // clampToMap: 지도 위·아래 끝 행이 HUD에 가리지 않고 보이는 영역 끝에 오도록 HUD 높이만큼 여유를 둔다
    if (this.rules.clampToMap) {
      const min = -this.view.insetTopTiles;
      const max = Math.max(min, this.mapHeight - this.view.viewHeightTiles + this.view.insetBottomTiles);
      t = Math.min(Math.max(min, t), max);
    }
    return t;
  }

  /** 즉시 맞춤(판 시작·재시작) */
  snap(playerY: number, playerX?: number): void {
    this.focusY = playerY;
    this.lookOffset = 0; this.vertSec = 0; this.vertDir = 0;
    this.top = this.target();
    if (this.scrollsX && playerX !== undefined) { this.focusX = playerX; this.left = this.targetX(); }
  }

  /**
   * 고정 스텝 1회. stepScale = dt / (1/60) (lerpPerFrame이 60fps 기준이므로).
   * vertDir: 플레이어 세로 진행 방향(-1 위, 1 아래, 0 = 멈춤·가로) — 진행 방향 선행용
   */
  step(playerY: number, stepScale: number, vertDir: -1 | 0 | 1 = 0, playerX?: number): void {
    if (this.scrollsX && playerX !== undefined) {
      // 가로: 세로와 같은 데드존·보간(선행 없음)
      const dzx = this.rules.deadZoneTiles;
      if (playerX > this.focusX + dzx) this.focusX = playerX - dzx;
      else if (playerX < this.focusX - dzx) this.focusX = playerX + dzx;
      const tx = this.targetX();
      const kx = 1 - Math.pow(1 - Math.min(1, Math.max(0, this.rules.lerpPerFrame)), stepScale);
      this.left += (tx - this.left) * kx;
      if (Math.abs(tx - this.left) < 1e-3) this.left = tx;
    }
    const ahead = this.rules.lookAheadTiles ?? 0;
    if (ahead > 0) {
      if (vertDir !== 0 && vertDir === this.vertDir) this.vertSec += stepScale / 60;
      else this.vertSec = 0;
      this.vertDir = vertDir;
      const want = vertDir !== 0 && this.vertSec > (this.rules.lookAheadAfterSec ?? 0.3) ? vertDir * ahead : 0;
      const kl = 1 - Math.pow(1 - Math.min(1, Math.max(0, this.rules.lookAheadLerpPerFrame ?? 0.06)), stepScale);
      this.lookOffset += (want - this.lookOffset) * kl;
      if (Math.abs(want - this.lookOffset) < 1e-3) this.lookOffset = want;
    }
    const dz = this.rules.deadZoneTiles;
    if (playerY > this.focusY + dz) this.focusY = playerY - dz;
    else if (playerY < this.focusY - dz) this.focusY = playerY + dz;
    const t = this.target();
    const k = 1 - Math.pow(1 - Math.min(1, Math.max(0, this.rules.lerpPerFrame)), stepScale);
    this.top += (t - this.top) * k;
    if (Math.abs(t - this.top) < 1e-3) this.top = t;
  }

  get visibleTop(): number { return this.top + this.view.insetTopTiles; }
  get visibleBottom(): number { return this.top + this.view.viewHeightTiles - this.view.insetBottomTiles; }

  /** 발밑 y(타일 연속 좌표)가 보이는 지도 영역 안인가 */
  isOnScreen(y: number, x?: number): boolean {
    if (y < this.visibleTop || y > this.visibleBottom) return false;
    // T-214: 가로 스크롤 지도만 좌우도 본다(폭 11 이하 지도는 기존과 같음)
    return !this.scrollsX || x === undefined || (x >= this.visibleLeft && x <= this.visibleRight);
  }
}
