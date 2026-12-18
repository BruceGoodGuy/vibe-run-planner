import {
  CheckinActivitySchema,
  CheckinRequestSchema,
  ShoeCreateSchema,
  type Result,
} from '@run-planner/contracts';
import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import type { AppEnv } from '../../lib/app-env';
import { apiError } from '../../lib/errors';
import type { CheckinError, CheckinService } from './checkin-service';

type CheckinFor = (c: Context<AppEnv>, userId: string) => CheckinService;

const ActivityIdSchema = CheckinActivitySchema.shape.id;

const errors: Record<CheckinError, readonly [404 | 409 | 500, string]> = {
  not_found: [404, 'Không tìm thấy buổi chạy.'],
  shoe_not_found: [404, 'Không tìm thấy đôi giày.'],
  conflict: [409, 'Đã đủ số giày tối đa. Hãy cho nghỉ bớt giày cũ.'],
  corrupt_row: [500, 'Không đọc được dữ liệu đã lưu.'],
};

function respond<T extends object>(
  c: Context<AppEnv>,
  result: Result<T, CheckinError>,
  success: 200 | 201 = 200,
) {
  if (result.ok) return c.json(result.value, success);
  const [status, message] = errors[result.error];
  if (status === 500) c.var.log.error(result.error);
  return apiError(c, status, result.error, message);
}

/** Check-in sau buổi chạy và giày (T22). Gắn dưới `/api`, sau phiên, CSRF và rate limit. */
export function checkinRoutes(serviceFor: CheckinFor) {
  const routes = new Hono<AppEnv>();
  const limited = bodyLimit({
    maxSize: 4 * 1024,
    onError: (c) => apiError(c, 413, 'body_too_large', 'Dữ liệu quá lớn'),
  });
  const noSession = (c: Context<AppEnv>) => apiError(c, 401, 'unauthorized', 'Cần đăng nhập');
  const invalid = (c: Context<AppEnv>) =>
    apiError(c, 400, 'invalid_body', 'Dữ liệu check-in chưa hợp lệ.');

  async function readJson(c: Context<AppEnv>): Promise<unknown> {
    try {
      return await c.req.json();
    } catch {
      return undefined;
    }
  }

  routes.get('/checkins/pending', async (c) => {
    const session = c.get('session');
    if (!session) return noSession(c);
    return respond(c, await serviceFor(c, session.userId).pending());
  });

  routes.get('/activities/:id/checkin', async (c) => {
    const session = c.get('session');
    if (!session) return noSession(c);
    const id = ActivityIdSchema.safeParse(c.req.param('id'));
    if (!id.success) return invalid(c);
    return respond(c, await serviceFor(c, session.userId).view(id.data));
  });

  routes.post('/activities/:id/checkin', limited, async (c) => {
    const session = c.get('session');
    if (!session) return noSession(c);
    const id = ActivityIdSchema.safeParse(c.req.param('id'));
    const body = CheckinRequestSchema.safeParse(await readJson(c));
    if (!id.success || !body.success) return invalid(c);
    // Hàng đợi offline gửi kèm Idempotency-Key = clientId; khác nhau là request hỏng.
    const key = c.req.header('Idempotency-Key');
    if (key !== undefined && key !== body.data.clientId) return invalid(c);
    return respond(c, await serviceFor(c, session.userId).save(id.data, body.data));
  });

  routes.post('/shoes', limited, async (c) => {
    const session = c.get('session');
    if (!session) return noSession(c);
    const body = ShoeCreateSchema.safeParse(await readJson(c));
    if (!body.success) return apiError(c, 400, 'invalid_body', 'Thông tin giày chưa hợp lệ.');
    return respond(c, await serviceFor(c, session.userId).createShoe(body.data), 201);
  });

  return routes;
}
