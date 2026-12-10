import type {
  AuthenticationResponse,
  NewCredential,
  RegistrationResponse,
  Result,
} from '@run-planner/contracts';
import type { Repos, UserRepos } from '@run-planner/db';

/** Đồng hồ (ms từ epoch). Test dùng đồng hồ giả để kiểm phiên hết hạn. */
export interface Clock {
  nowMs(): number;
}

/** Byte ngẫu nhiên an toàn mật mã (`crypto.getRandomValues`). */
export interface RandomSource {
  bytes(length: number): Uint8Array<ArrayBuffer>;
}

/** Báo cho chủ tài khoản khi một mã khôi phục vừa được dùng. Không gửi mã hay liên kết bí mật. */
export interface Mailer {
  notifyRecovery(): Promise<Result<void, 'email_failed'>>;
}

export interface TurnstileVerifier {
  /** IP, nếu có, lấy từ CF-Connecting-IP do Cloudflare đặt. */
  verify(token: string, remoteIp?: string): Promise<Result<void, 'denied' | 'unavailable'>>;
}

/** Phần dữ liệu đăng nhập service cần: tra cứu trước khi biết user, và repo theo từng user. */
export interface AuthStore {
  readonly lookup: Repos['authLookup'];
  forUser(
    userId: string,
  ): Pick<
    UserRepos,
    'getUser' | 'credentials' | 'sessions' | 'loginLog' | 'recoveryCodes' | 'securityEvents'
  >;
}

export interface RelyingParty {
  readonly id: string;
  readonly name: string;
  readonly origin: string;
}

export interface StoredPasskey {
  readonly credentialId: string;
  readonly publicKey: string;
  readonly signCount: number;
  readonly transports: readonly string[];
}

/** Kiểm và tiêu thụ challenge; `false` thì ceremony thất bại. */
export type ChallengeCheck = (challenge: string) => Promise<boolean>;

/** Port WebAuthn. Cài đặt: `simpleWebAuthn()` trong `@run-planner/adapters`. */
export interface PasskeyCeremony {
  registrationOptions(input: {
    rp: RelyingParty;
    userHandle: string;
    userName: string;
    challenge: Uint8Array<ArrayBuffer>;
    exclude: readonly StoredPasskey[];
  }): Promise<{ options: Record<string, unknown>; challenge: string }>;
  verifyRegistration(input: {
    rp: RelyingParty;
    response: RegistrationResponse;
    checkChallenge: ChallengeCheck;
  }): Promise<Result<Omit<NewCredential, 'deviceLabel'>, 'invalid'>>;
  authenticationOptions(input: {
    rp: RelyingParty;
    challenge: Uint8Array<ArrayBuffer>;
  }): Promise<{ options: Record<string, unknown>; challenge: string }>;
  verifyAuthentication(input: {
    rp: RelyingParty;
    response: AuthenticationResponse;
    checkChallenge: ChallengeCheck;
    passkey: StoredPasskey;
    /** Id người dùng chủ passkey; `userHandle` trong response (nếu có) phải khớp (WebAuthn L3 §7.2). */
    userHandle: string;
  }): Promise<Result<{ signCount: number }, 'invalid'>>;
}
