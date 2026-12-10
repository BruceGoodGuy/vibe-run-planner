import type { Context } from 'hono';
import { deleteCookie, setCookie } from 'hono/cookie';
import { SESSION_COOKIE } from '../../lib/session';
import { RECOVERY_GRANT_TTL_MS, SESSION_TTL_MS } from './policy';

/** SECURITY §1: HttpOnly, Secure, SameSite=Strict, Path=/, không Domain (`__Host-`). */
const FLAGS = { httpOnly: true, secure: true, sameSite: 'Strict', path: '/' } as const;

export function setSessionCookie(c: Context, sessionId: string): void {
  setCookie(c, SESSION_COOKIE, sessionId, {
    ...FLAGS,
    maxAge: Math.floor(SESSION_TTL_MS / 1000),
  });
}

export function clearSessionCookie(c: Context): void {
  deleteCookie(c, SESSION_COOKIE, FLAGS);
}

/**
 * Cookie phiên khôi phục (T07, schema bản 2): cùng thuộc tính `__Host-`, hạn 5 phút. Chỉ hai endpoint
 * tạo passkey của luồng khôi phục đọc nó; `requireSession` chỉ nhận `__Host-session`.
 */
export const RECOVERY_COOKIE = '__Host-recovery';

export function setRecoveryCookie(c: Context, grantId: string): void {
  setCookie(c, RECOVERY_COOKIE, grantId, {
    ...FLAGS,
    maxAge: Math.floor(RECOVERY_GRANT_TTL_MS / 1000),
  });
}

export function clearRecoveryCookie(c: Context): void {
  deleteCookie(c, RECOVERY_COOKIE, FLAGS);
}
