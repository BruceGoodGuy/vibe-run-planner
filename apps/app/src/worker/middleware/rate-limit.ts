import type { MiddlewareHandler } from 'hono';
import type { AppEnv } from '../lib/app-env';
import type { AppConfig } from '../lib/env';
import { apiError } from '../lib/errors';
import { isApiPath } from '../lib/http';

/** Một luật rate limit: route nào, dùng binding nào. Luật đầu tiên khớp được áp dụng. */
export interface RateLimitRule {
  readonly id: string;
  readonly limiter: keyof AppConfig['rateLimiters'];
  readonly matches: (path: string) => boolean;
}

/** Đăng nhập chặt (10/phút, T06–T07), mọi API khác 100/phút. Ngưỡng khai ở wrangler.jsonc. */
export const RATE_LIMIT_RULES: readonly RateLimitRule[] = [
  {
    id: 'auth',
    limiter: 'auth',
    matches: (path) => path === '/api/auth' || path.startsWith('/api/auth/'),
  },
  // Gọi AI tốn tiền: chung ngưỡng chặt 10/phút (T23). GET cùng đường dẫn cũng tính.
  {
    id: 'ai-review',
    limiter: 'auth',
    matches: (path) => /^\/api\/activities\/[^/]+\/review$/u.test(path),
  },
  // Thử lại đồng bộ gọi intervals.icu: dùng ngưỡng chặt (10/phút), khoá riêng (T62).
  { id: 'sync-pull', limiter: 'auth', matches: (path) => path === '/api/sync/pull' },
  { id: 'api', limiter: 'api', matches: isApiPath },
];

/** Binding Workers Rate Limiting chỉ có chu kỳ 10 hoặc 60 giây; app dùng 60. */
export const RETRY_AFTER_SECONDS = 60;

/** Giới hạn theo IP và theo route. "Sai 5 lần khoá 15 phút" cần lưu trạng thái: T07. */
export function rateLimit(
  rules: readonly RateLimitRule[] = RATE_LIMIT_RULES,
): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const rule = rules.find((r) => r.matches(c.req.path));
    if (!rule) return next();
    const ip = c.req.header('CF-Connecting-IP');
    // Trên Cloudflare header này luôn có; thiếu ở production là bất thường (cả nhóm chung khoá).
    if (!ip && c.var.config.mode === 'production') c.var.log.warn('missing_client_ip');
    const key = `${rule.id}:${ip ?? 'unknown'}`;
    const { success } = await c.var.config.rateLimiters[rule.limiter].limit({ key });
    if (!success) {
      c.var.log.warn('rate_limited', { rule: rule.id, path: c.req.path });
      c.header('Retry-After', String(RETRY_AFTER_SECONDS));
      return apiError(
        c,
        429,
        'rate_limited',
        `Quá nhiều yêu cầu. Thử lại sau ${RETRY_AFTER_SECONDS / 60} phút.`,
      );
    }
    return next();
  };
}
