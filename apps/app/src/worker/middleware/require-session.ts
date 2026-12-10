import type { WorkerMode } from '@run-planner/contracts';
import type { MiddlewareHandler } from 'hono';
import { getCookie } from 'hono/cookie';
import type { Context } from 'hono';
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
  {
    method: 'POST',
    path: '/api/auth/setup/options',
    reason:
      'Thiết lập lần đầu khi chưa có tài khoản; chặn bằng SETUP_TOKEN và đóng khi đã có người dùng.',
  },
  {
    method: 'POST',
    path: '/api/auth/setup/verify',
    reason: 'Như setup/options; challenge dùng một lần, tạo người dùng đầu tiên nguyên tử.',
  },
  {
    method: 'POST',
    path: '/api/auth/login/options',
    reason: 'Bắt đầu đăng nhập: chỉ cấp challenge, không trả dữ liệu người dùng.',
  },
  {
    method: 'POST',
    path: '/api/auth/login/verify',
    reason: 'Đăng nhập bằng passkey: chữ ký WebAuthn là bằng chứng, rồi mới cấp phiên.',
  },
  {
    method: 'GET',
    path: '/api/auth/recovery/config',
    reason: 'Site key Turnstile công khai cho màn mã khôi phục; không chạm dữ liệu.',
  },
  {
    method: 'POST',
    path: '/api/auth/recovery',
    reason:
      'Đăng nhập bằng mã khôi phục khi mất passkey: Turnstile, hạn mức theo IP rồi mới PBKDF2 (T07).',
  },
  {
    method: 'POST',
    path: '/api/auth/recovery/passkey/options',
    reason: 'Chỉ chạy khi có cookie phiên khôi phục còn hạn; cấp challenge đăng ký gắn phiên đó.',
  },
  {
    method: 'POST',
    path: '/api/auth/recovery/passkey/verify',
    reason: 'Như trên; challenge dùng một lần, lưu passkey và đổi sang phiên thường nguyên tử.',
  },
  {
    method: 'POST',
    path: '/api/auth/logout',
    reason: 'Xoá cookie kể cả khi phiên đã hết hạn; chỉ thu hồi phiên của chính cookie đó.',
  },
];

/** Chỉ công khai khi `ENV=test` (e2e tạo dữ liệu, phiên). Ở chế độ khác vẫn cần phiên. */
export const TEST_ONLY_PUBLIC_ROUTES: readonly PublicRoute[] = [
  { method: 'GET', path: '/api/__test__/ping', reason: 'Kiểm khung endpoint test-only.' },
  {
    method: 'POST',
    path: '/api/__test__/session',
    reason: 'e2e WebKit không có passkey ảo: tạo người dùng và phiên trực tiếp.',
  },
  {
    method: 'POST',
    path: '/api/__test__/passkey',
    reason: 'e2e cần người dùng có passkey để xác minh lại (T07); người dùng test không có sẵn.',
  },
  {
    method: 'POST',
    path: '/api/__test__/reset-auth',
    reason: 'e2e chạy lại luồng thiết lập lần đầu: xoá mọi người dùng của DB test.',
  },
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
export function requireSession(deps: {
  /** Verifier gắn với D1 của request (composition root dựng). */
  verifierFor: (c: Context<AppEnv>) => SessionVerifier;
}): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    if (isPublicRoute(c.req.method, c.req.path, c.var.config.mode)) return next();
    const raw = getCookie(c, SESSION_COOKIE);
    const result = raw ? await deps.verifierFor(c).verify(raw) : undefined;
    if (!result?.ok) return apiError(c, 401, 'unauthorized', 'Cần đăng nhập');
    c.set('session', result.value);
    return next();
  };
}
