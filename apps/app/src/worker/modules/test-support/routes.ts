import { DisplayNameSchema } from '@run-planner/contracts';
import { resetAllUsers } from '@run-planner/db/testing';
import { Hono, type Context } from 'hono';
import type { AppEnv } from '../../lib/app-env';
import { apiError } from '../../lib/errors';
import { deviceLabel, setSessionCookie, type AuthService } from '../auth';

export interface TestSupportDeps {
  readonly serviceFor: (c: Context<AppEnv>) => AuthService;
}

/**
 * `/api/__test__/*`: chỉ hoạt động khi `ENV=test` (e2e, TESTING.md). Ở mọi chế độ khác trả
 * 404 như route không tồn tại. Ba lớp chặn: kiểm ở đây, allowlist chỉ khi `ENV=test`
 * (require-session), và request-context từ chối host không phải localhost/*.test.
 */
export function testSupportRoutes({ serviceFor }: TestSupportDeps): Hono<AppEnv> {
  const routes = new Hono<AppEnv>();
  routes.use('*', async (c, next) => {
    if (c.var.config.mode !== 'test') return apiError(c, 404, 'not_found', 'Không tìm thấy');
    return next();
  });
  routes.get('/ping', (c) => c.json({ ok: true }));

  /**
   * Tạo người dùng mới và phiên của họ. Trả `sessionId` trong body vì Playwright WebKit trên
   * http://localhost không gửi lại cookie `Secure`; e2e tự nạp cookie (xem e2e/helpers/auth.ts).
   */
  routes.post('/session', async (c) => {
    const body = await c.req.json<unknown>().catch(() => ({}));
    const raw = (body as { displayName?: unknown }).displayName;
    const name = DisplayNameSchema.safeParse(raw ?? 'Người dùng e2e');
    if (!name.success) return apiError(c, 400, 'invalid_body', 'Dữ liệu không hợp lệ');
    const service = serviceFor(c);
    const user = await service.createUserForTest(name.data);
    const session = await service.issueSessionForTest(user.id, {
      deviceLabel: deviceLabel(c.req.header('User-Agent')),
      country: null,
    });
    setSessionCookie(c, session.sessionId);
    return c.json({ userId: user.id, sessionId: session.sessionId });
  });

  /** Xoá mọi người dùng của DB test, để chạy lại luồng thiết lập lần đầu. */
  routes.post('/reset-auth', async (c) => {
    await resetAllUsers(c.var.config.db);
    return c.body(null, 204);
  });

  return routes;
}
