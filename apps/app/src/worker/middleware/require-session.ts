import type { WorkerMode } from '@run-planner/contracts';
import type { MiddlewareHandler } from 'hono';
import { getCookie } from 'hono/cookie';
import type { AppEnv } from '../lib/app-env';
import { apiError } from '../lib/errors';
import { SESSION_COOKIE, type SessionVerifier } from '../lib/session';

/** Route không cần phiên. Khớp chính xác method + path; mỗi mục phải có lý do. */
export interface PublicRoute {
  readonly method: 'GET' | 'POST';
  readonly path: string;
  readonly reason: string;
}

export const PUBLIC_ROUTES: readonly PublicRoute[] = [
  {
    method: 'GET',
    path: '/api/health',
    reason: 'Smoke test sau khi đưa lên production; không nhận input, không chạm dữ liệu.',
  },
];

/** Chỉ công khai khi `ENV=test` (e2e tạo dữ liệu, phiên). Ở chế độ khác vẫn cần phiên. */
export const TEST_ONLY_PUBLIC_ROUTES: readonly PublicRoute[] = [
  { method: 'GET', path: '/api/__test__/ping', reason: 'Kiểm khung endpoint test-only.' },
];

export function isPublicRoute(method: string, path: string, mode: WorkerMode): boolean {
  const routes = mode === 'test' ? [...PUBLIC_ROUTES, ...TEST_ONLY_PUBLIC_ROUTES] : PUBLIC_ROUTES;
  // HEAD đi cùng route GET (Hono xử lý HEAD bằng handler GET).
  const effective = method === 'HEAD' ? 'GET' : method;
  return routes.some((route) => route.method === effective && route.path === path);
}

/**
 * Mặc định chặn (SECURITY §1): mọi `/api/*` ngoài allowlist cần cookie `__Host-session`
 * hợp lệ, kể cả route không tồn tại (401 thay vì 404 để không lộ route nào có).
 */
export function requireSession(deps: { verifier: SessionVerifier }): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    if (isPublicRoute(c.req.method, c.req.path, c.var.config.mode)) return next();
    const raw = getCookie(c, SESSION_COOKIE);
    const result = raw ? await deps.verifier.verify(raw) : undefined;
    if (!result?.ok) return apiError(c, 401, 'unauthorized', 'Cần đăng nhập');
    c.set('session', result.value);
    return next();
  };
}
