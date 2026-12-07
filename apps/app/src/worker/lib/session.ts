import { err, type Result } from '@run-planner/contracts';

/** Phiên đăng nhập đã xác minh. T06 bổ sung trường khi có bảng `sessions` trong D1. */
export interface Session {
  readonly id: string;
}

export type SessionError = 'invalid' | 'expired';

/** Port xác minh cookie phiên. T06 cài đặt bằng repository D1 (so hash, hạn 30 ngày). */
export interface SessionVerifier {
  verify(rawSessionId: string): Promise<Result<Session, SessionError>>;
}

/** Bản dùng tới khi có passkey (T06): không phiên nào hợp lệ. */
export const denyAllSessions: SessionVerifier = {
  verify: () => Promise.resolve(err('invalid')),
};

/** Tên cookie phiên (SECURITY §1): `__Host-` buộc Secure, Path=/, không Domain. */
export const SESSION_COOKIE = '__Host-session';
