import { err, type Result } from '@run-planner/contracts';

/** Phiên đăng nhập đã xác minh (T06). */
export interface Session {
  /** SHA-256 hex của ID phiên trong cookie; cũng là id công khai của phiên (thu hồi, liệt kê). */
  readonly idHash: string;
  readonly userId: string;
}

export type SessionError = 'invalid' | 'expired';

/** Port xác minh cookie phiên. Cài đặt bằng D1: `d1SessionVerifier` (module auth). */
export interface SessionVerifier {
  verify(rawSessionId: string): Promise<Result<Session, SessionError>>;
}

/** Chỉ cho test middleware: không phiên nào hợp lệ. */
export const denyAllSessions: SessionVerifier = {
  verify: () => Promise.resolve(err('invalid')),
};

/** Tên cookie phiên (SECURITY §1): `__Host-` buộc Secure, Path=/, không Domain. */
export const SESSION_COOKIE = '__Host-session';
