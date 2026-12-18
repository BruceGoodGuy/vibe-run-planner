import { TestPasskeyRequestSchema, TestSessionRequestSchema } from '@run-planner/contracts';
import { resetAllUsers } from '@run-planner/db/testing';
import type { UserRepos } from '@run-planner/db';
import { Hono, type Context } from 'hono';
import type { AppEnv } from '../../lib/app-env';
import { apiError } from '../../lib/errors';
import { deviceLabel, setSessionCookie, type AuthService } from '../auth';
import { calendarNow } from '../profile';
import { seedPlanTraining } from './plan-training';
import { seedLowHrv, type LowHrvServices } from './low-hrv';
import { seedPainProposal, type PainProposalServices } from './pain-proposal';
import { seedTest5k } from './test-5k';

export interface TestSupportDeps {
  readonly serviceFor: (c: Context<AppEnv>) => AuthService;
  readonly planTraining?: {
    clock: Parameters<typeof calendarNow>[0];
    repoFor: (c: Context<AppEnv>, userId: string) => UserRepos;
    servicesFor?: (c: Context<AppEnv>, userId: string) => PainProposalServices & LowHrvServices;
  };
}

/**
 * `/api/__test__/*`: chỉ hoạt động khi `ENV=test` (e2e, TESTING.md). Ở mọi chế độ khác trả
 * 404 như route không tồn tại. Ba lớp chặn: kiểm ở đây, allowlist chỉ khi `ENV=test`
 * (require-session), và request-context từ chối host không phải localhost/*.test.
 */
export function testSupportRoutes({ serviceFor, planTraining }: TestSupportDeps): Hono<AppEnv> {
  const routes = new Hono<AppEnv>();
  routes.use('*', async (c, next) => {
    if (c.var.config.mode !== 'test') return apiError(c, 404, 'not_found', 'Không tìm thấy');
    return next();
  });
  routes.get('/ping', (c) => c.json({ ok: true }));
  routes.post('/plan-training', async (c) => {
    const session = c.get('session');
    if (!session || !planTraining) return apiError(c, 404, 'not_found', 'Không tìm thấy');
    const { today, now } = calendarNow(planTraining.clock);
    await seedPlanTraining(planTraining.repoFor(c, session.userId), today, now);
    return c.json({ today });
  });

  routes.post('/pain-proposal', async (c) => {
    const session = c.get('session');
    if (!session || !planTraining?.servicesFor)
      return apiError(c, 404, 'not_found', 'Không tìm thấy');
    const { today, now } = calendarNow(planTraining.clock);
    await seedPainProposal(
      planTraining.repoFor(c, session.userId),
      planTraining.servicesFor(c, session.userId),
      today,
      now,
    );
    return c.json({ today });
  });

  routes.post('/low-hrv', async (c) => {
    const session = c.get('session');
    if (!session || !planTraining?.servicesFor)
      return apiError(c, 404, 'not_found', 'Không tìm thấy');
    const { today, now } = calendarNow(planTraining.clock);
    await seedLowHrv(
      planTraining.repoFor(c, session.userId),
      planTraining.servicesFor(c, session.userId),
      today,
      now,
    );
    return c.json({ today });
  });

  routes.post('/test-5k', async (c) => {
    const session = c.get('session');
    if (!session || !planTraining) return apiError(c, 404, 'not_found', 'Không tìm thấy');
    const { today, now } = calendarNow(planTraining.clock);
    const activityId = await seedTest5k(planTraining.repoFor(c, session.userId), today, now);
    return c.json({ activityId, today });
  });

  /**
   * Tạo người dùng mới (hoặc dùng `userId` có sẵn) và cấp một phiên. Trả `sessionId` trong body vì
   * Playwright WebKit trên http://localhost không gửi lại cookie `Secure`; e2e tự nạp cookie
   * (xem e2e/helpers/auth.ts).
   */
  routes.post('/session', async (c) => {
    const body = TestSessionRequestSchema.safeParse(await c.req.json<unknown>().catch(() => ({})));
    if (!body.success) return apiError(c, 400, 'invalid_body', 'Dữ liệu không hợp lệ');
    const service = serviceFor(c);
    const userId =
      body.data.userId ??
      (await service.createUserForTest(body.data.displayName ?? 'Người dùng e2e')).id;
    const session = await service.issueSessionForTest(userId, {
      deviceLabel: deviceLabel(c.req.header('User-Agent')),
      country: null,
    });
    setSessionCookie(c, session.sessionId);
    return c.json({ userId, sessionId: session.sessionId });
  });

  /**
   * Gắn một passkey có sẵn khoá công khai vào người dùng test (T07). Người dùng tạo bằng `/session`
   * chưa có passkey nên không xác minh lại được; e2e giữ khoá bí mật (authenticator phần mềm hoặc
   * passkey ảo của Chromium) để ký thật ở các bước sau.
   */
  routes.post('/passkey', async (c) => {
    const body = TestPasskeyRequestSchema.safeParse(await c.req.json<unknown>().catch(() => ({})));
    if (!body.success) return apiError(c, 400, 'invalid_body', 'Dữ liệu không hợp lệ');
    const { userId, credentialId, publicKey } = body.data;
    const added = await serviceFor(c).addPasskeyForTest(userId, { credentialId, publicKey });
    return added ? c.body(null, 204) : apiError(c, 409, 'conflict', 'Không thêm được passkey');
  });

  /** Xoá mọi người dùng của DB test, để chạy lại luồng thiết lập lần đầu. */
  routes.post('/reset-auth', async (c) => {
    await resetAllUsers(c.var.config.db);
    return c.body(null, 204);
  });

  return routes;
}
