import { ProfileAttemptIdSchema, ProfilePatchSchema } from '@run-planner/contracts';
import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import type { AppEnv } from '../../lib/app-env';
import { apiError } from '../../lib/errors';
import type { ProfileService } from './service';

export function parseProfileAttempt(c: Context<AppEnv>) {
  // Từ chối tham số lặp để form và nháp luôn cùng hiểu một lượt.
  const values = c.req.queries('attemptId');
  return ProfileAttemptIdSchema.optional().safeParse(values?.length === 1 ? values[0] : values);
}

export type ProfileServiceFor = (c: Context<AppEnv>, userId: string) => ProfileService;

export function profileRoutes(serviceFor: ProfileServiceFor) {
  const routes = new Hono<AppEnv>();

  routes.get('/plan-data', async (c) => {
    const session = c.get('session');
    if (!session) return apiError(c, 401, 'unauthorized', 'Cần đăng nhập');
    const attempt = parseProfileAttempt(c);
    if (!attempt.success)
      return apiError(c, 400, 'invalid_attempt_id', 'Mã lượt lập plan không hợp lệ.');
    const { readiness, saved } = await serviceFor(c, session.userId).inspect(attempt.data);
    return c.json({ ...readiness, saved });
  });

  routes.patch(
    '/',
    bodyLimit({
      maxSize: 16 * 1024,
      onError: (c) => apiError(c, 413, 'payload_too_large', 'Dữ liệu quá lớn'),
    }),
    async (c) => {
      const session = c.get('session');
      if (!session) return apiError(c, 401, 'unauthorized', 'Cần đăng nhập');
      const attempt = parseProfileAttempt(c);
      if (!attempt.success)
        return apiError(c, 400, 'invalid_attempt_id', 'Mã lượt lập plan không hợp lệ.');
      const invalid = () => apiError(c, 400, 'invalid_body', 'Dữ liệu lập plan chưa hợp lệ.');
      const form = ProfilePatchSchema.safeParse(await c.req.json<unknown>().catch(() => undefined));
      if (!form.success) return invalid();
      const saved = await serviceFor(c, session.userId).patch(form.data, attempt.data);
      if (saved.ok) return c.json(saved.value);
      return saved.error === 'activity_not_found'
        ? apiError(c, 404, saved.error, 'Không tìm thấy buổi chạy.')
        : invalid();
    },
  );
  return routes;
}
