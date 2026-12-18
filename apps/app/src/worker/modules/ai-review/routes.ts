import { AiReviewSchema, CheckinActivitySchema } from '@run-planner/contracts';
import { Hono, type Context } from 'hono';
import type { AppEnv } from '../../lib/app-env';
import { apiError } from '../../lib/errors';
import type { AiReviewError, createAiReviewService } from './service';

type Service = ReturnType<typeof createAiReviewService>;
const ActivityIdSchema = CheckinActivitySchema.shape.id;

const errors: Record<AiReviewError, readonly [404 | 409 | 429 | 502 | 500, string]> = {
  not_found: [404, 'Không tìm thấy buổi chạy.'],
  not_configured: [409, 'Máy chủ chưa cấu hình AI.'],
  daily_limit: [429, 'Đã đủ số lượt nhận xét AI hôm nay. Thử lại sau.'],
  ai_failed: [502, 'AI chưa trả lời được. Thử lại sau.'],
  internal: [500, 'Lỗi máy chủ'],
};

/** Nhận xét AI của buổi chạy (T23). Gắn dưới `/api`, sau phiên, CSRF và rate limit. */
export function aiReviewRoutes(serviceFor: (c: Context<AppEnv>, userId: string) => Service) {
  const routes = new Hono<AppEnv>();
  const handle =
    (run: (s: Service, id: string) => ReturnType<Service['read']>) =>
    async (c: Context<AppEnv>) => {
      const session = c.get('session');
      if (!session) return apiError(c, 401, 'unauthorized', 'Cần đăng nhập');
      const id = ActivityIdSchema.safeParse(c.req.param('id'));
      if (!id.success) return apiError(c, 404, 'not_found', errors.not_found[1]);
      const result = await run(serviceFor(c, session.userId), id.data);
      if (result.ok) return c.json(AiReviewSchema.parse(result.value));
      const [status, message] = errors[result.error];
      if (status >= 500) c.var.log.error('ai_review', { error: result.error });
      return apiError(c, status, result.error, message);
    };
  routes.get(
    '/activities/:id/review',
    handle((s, id) => s.read(id)),
  );
  routes.post(
    '/activities/:id/review',
    handle((s, id) => s.generate(id)),
  );
  return routes;
}
