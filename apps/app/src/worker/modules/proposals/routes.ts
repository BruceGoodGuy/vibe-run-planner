import {
  PlanIdSchema,
  ProposalsSchema,
  ReadinessProposalCreatedSchema,
  type Proposals,
  type Result,
} from '@run-planner/contracts';
import { Hono, type Context } from 'hono';
import type { AppEnv } from '../../lib/app-env';
import { apiError } from '../../lib/errors';
import type { createProposalsService, ProposalError, ReadinessProposalError } from './service';

type Service = ReturnType<typeof createProposalsService>;

const errors: Record<ProposalError, readonly [404 | 409 | 500, string]> = {
  not_found: [404, 'Không tìm thấy đề xuất.'],
  not_pending: [409, 'Đề xuất này đã được xử lý.'],
  unsupported: [409, 'App chưa đọc được loại đề xuất này. Bạn chỉ có thể từ chối.'],
  blocked: [409, 'Đề xuất không qua kiểm tra plan nên không duyệt được.'],
  stale: [409, 'Plan đã đổi sau khi tạo đề xuất. Hãy từ chối đề xuất này.'],
  internal: [500, 'Lỗi máy chủ'],
};

const readinessErrors: Record<ReadinessProposalError, readonly [409 | 500, string]> = {
  hrv_not_low: [409, 'HRV 7 ngày không thấp hơn dải bình thường nên không có đề xuất.'],
  no_hard_workout: [409, 'Hôm nay và ngày mai không có bài nặng để đổi.'],
  internal: [500, 'Lỗi máy chủ'],
};

/** Hộp thư đề xuất (T28). Gắn dưới `/api/proposals`, sau phiên, CSRF và rate limit. */
export function proposalsRoutes(serviceFor: (c: Context<AppEnv>, userId: string) => Service) {
  const routes = new Hono<AppEnv>();
  const reply = (c: Context<AppEnv>, result: Result<Proposals, ProposalError>) => {
    if (result.ok) return c.json(ProposalsSchema.parse(result.value));
    const [status, message] = errors[result.error];
    if (status === 500) c.var.log.error('proposal', { error: result.error });
    return apiError(c, status, result.error, message);
  };
  routes.get('/', async (c) => {
    const session = c.get('session');
    if (!session) return apiError(c, 401, 'unauthorized', 'Cần đăng nhập');
    return c.json(ProposalsSchema.parse(await serviceFor(c, session.userId).list()));
  });
  routes.post('/readiness', async (c) => {
    const session = c.get('session');
    if (!session) return apiError(c, 401, 'unauthorized', 'Cần đăng nhập');
    const result = await serviceFor(c, session.userId).createFromReadiness();
    if (result.ok) return c.json(ReadinessProposalCreatedSchema.parse(result.value));
    const [status, message] = readinessErrors[result.error];
    if (status === 500) c.var.log.error('readiness_proposal', { error: result.error });
    return apiError(c, status, result.error, message);
  });
  for (const action of ['approve', 'reject'] as const)
    routes.post(`/:id/${action}`, async (c) => {
      const session = c.get('session');
      if (!session) return apiError(c, 401, 'unauthorized', 'Cần đăng nhập');
      const id = PlanIdSchema.safeParse(c.req.param('id'));
      if (!id.success) return apiError(c, 404, 'not_found', errors.not_found[1]);
      return reply(c, await serviceFor(c, session.userId)[action](id.data));
    });
  return routes;
}
