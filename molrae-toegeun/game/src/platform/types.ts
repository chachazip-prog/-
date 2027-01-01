/**
 * 앱인토스 SDK 어댑터 인터페이스. 게임 코드는 이 인터페이스만 사용하고 SDK를 직접 import하지 않는다.
 * 구현: mock.ts(로컬), toss.ts(@apps-in-toss/web-framework 3.x)
 */

export interface StorageAdapter {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

export type AdKind = 'interstitial' | 'rewarded';

export type AdResult =
  | { status: 'shown' }
  | { status: 'rewarded'; unitType: string; unitAmount: number }
  | { status: 'dismissed_without_reward' }
  | { status: 'unsupported' }
  | { status: 'not_loaded' }
  | { status: 'failed'; reason: string };

export interface AdsAdapter {
  /** 환경이 전면형 광고(전면/보상형 공통 API)를 지원하는지. false면 광고 UI 자체를 숨긴다. */
  /** kind를 주면 그 종류의 광고 ID까지 있어야 true(T-470) */
  isSupported(kind?: AdKind): boolean;
  /** T-470: true면 이 기기에서 광고를 한 번이라도 불러온 뒤에만 버튼을 보임(출시 직후 광고가 안 나오는 기간에 누를 수 없는 버튼 방지) */
  readonly needsProof?: boolean;
  /** 광고 미리 로드. 플레이 시작 전·결과 화면 진입 시 호출 권장 */
  preload(kind: AdKind): Promise<boolean>;
  isLoaded(kind: AdKind): boolean;
  /**
   * 광고 노출. 규칙: 플레이 도중 호출 금지, 전면광고는 호출 전 UI로 예고, 빈도는 데이터로 제어.
   * (이 규칙은 호출 측 책임 — 어댑터는 강제하지 않음)
   */
  show(kind: AdKind): Promise<AdResult>;
}

export type LeaderboardSubmitResult = 'success' | 'unsupported' | 'leaderboard_not_found' | 'profile_not_found' | 'unparsable_score' | 'failed';

export interface LeaderboardAdapter {
  isSupported(): boolean;
  submitScore(score: number): Promise<LeaderboardSubmitResult>;
  open(): Promise<void>;
}

export interface ShareAdapter {
  isSupported(): boolean;
  /** 네이티브 공유 시트로 텍스트 공유 */
  shareText(message: string): Promise<boolean>;
  /**
   * T-175 동료 초대(D-143): 앱으로 들어오는 공유 링크 만들기. path는 쿼리만('?inv=1.3.12'), 어댑터가 intoss://{appName}/ 앞부분을 붙인다.
   * 실패·미지원이면 null(호출 측은 링크 없이 공유하지 않는다)
   */
  createLink(pathAndQuery: string): Promise<string | null>;
  /** T-455 사진(PNG base64)을 기기에 저장. 없거나 'none'이면 미지원. saved = 저장 끝, started = 브라우저 공유·내려받기 시작 */
  saveImage?(base64: string, fileName: string): Promise<'saved' | 'started' | 'none' | 'failed'>;
}

/** T-175 인앱결제(SDK 3.10 IAP). 결제 기능 플래그가 꺼져 있으면 호출하지 않는다(D-028·D-142) */
export interface IapProduct { readonly sku: string; readonly displayName: string; readonly displayAmount: string; readonly type: 'CONSUMABLE' | 'NON_CONSUMABLE' | 'OTHER' }
export interface IapOrderRef { readonly orderId: string; readonly sku: string }
export type IapPurchaseResult = { status: 'success'; orderId: string } | { status: 'failed'; reason: string } | { status: 'unsupported' };

export interface IapAdapter {
  /** 토스 앱 최소 버전(5.219.0) 이상 등 결제 가능 환경인가. false면 결제 버튼을 숨긴다 */
  isSupported(): boolean;
  products(): Promise<IapProduct[]>;
  /**
   * 주문서 열기. grant는 SDK의 processProductGrant 안에서 불린다: Storage에 지급하고 30초 안에 true를 돌려줘야 한다.
   * (어댑터가 30초 시간 제한을 건다 — 늦으면 false로 응답해 토스가 환불 안내를 하게 둔다)
   */
  purchase(sku: string, grant: (orderId: string) => Promise<boolean>): Promise<IapPurchaseResult>;
  /** 결제는 됐지만 지급이 끝나지 않은 주문(앱 시작 때 재지급) */
  pendingOrders(): Promise<IapOrderRef[]>;
  /** 지급 완료 알림 */
  completeGrant(orderId: string): Promise<boolean>;
  /** 완료·환불 주문(광고 제거 복원·환불 회수). 미지원이면 null */
  completedOrRefunded(): Promise<{ orderId: string; sku: string; status: 'COMPLETED' | 'REFUNDED' }[] | null>;
}

/** 세이프 에어리어 여백(CSS px) */
export interface SafeAreaInsets { readonly top: number; readonly bottom: number; readonly left: number; readonly right: number }

export interface Platform {
  readonly name: 'mock' | 'toss';
  /**
   * T-170(control-dpad §8-4): 세이프 에어리어 여백. 토스 = SDK SafeArea.get(), 로컬 = CSS env(safe-area-inset-*).
   * 알 수 없으면 0. 조작대를 홈 표시줄·제스처 영역 위로 올리는 데 쓴다
   */
  safeAreaInsets(): SafeAreaInsets;
  readonly storage: StorageAdapter;
  readonly ads: AdsAdapter;
  readonly leaderboard: LeaderboardAdapter;
  readonly share: ShareAdapter;
  readonly iap: IapAdapter;
  /** T-175 처음 진입한 URL(딥링크 쿼리 읽기용). 토스 = SDK Environment.initialURL, 로컬 = location.href */
  initialUrl(): string;
  /**
   * T-199 F2: 짧은 진동(햅틱). 토스 = SDK Device.triggerHaptic, 로컬 = 아무것도 안 함. 실패·미지원은 조용히 무시.
   * 선택 필드: 없는 어댑터(테스트용 등)는 진동 없음
   */
  /**
   * T-216(D-182) 게임 전용 익명 사용자 키(= getUserKeyForGame, SDK 3.x 이름 User.getAnonymousKey의 hash). 서버 연동이 켜졌을 때만 부른다.
   * 미지원·실패면 null. 키는 로그에 찍지 않고 서버 세션 발급에만 쓴다
   */
  anonymousKey?(): Promise<string | null>;
  haptic?(type: 'tickWeak' | 'tap' | 'tickMedium' | 'softMedium' | 'basicWeak' | 'basicMedium' | 'success'): void;
}

/** 광고 단위 ID 설정. 콘솔 발급 전이므로 비어 있음 — 실제 값은 데이터/환경변수로 주입 */
export interface AdUnitConfig {
  interstitial?: string;
  rewarded?: string;
}
