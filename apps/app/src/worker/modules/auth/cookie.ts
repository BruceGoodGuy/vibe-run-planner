import type { Context } from 'hono';
import { deleteCookie, setCookie } from 'hono/cookie';
import { SESSION_COOKIE } from '../../lib/session';
import { SESSION_TTL_MS } from './policy';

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
