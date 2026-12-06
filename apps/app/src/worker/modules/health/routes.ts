import type { HealthResponse } from '@run-planner/contracts';
import { Hono } from 'hono';

export interface HealthDeps {
  /** Phiên bản app, lấy từ `apps/app/package.json` lúc build. */
  readonly version: string;
}

/** `GET /api/health`: công khai, không nhận input, không chạm dữ liệu. */
export function healthRoutes({ version }: HealthDeps): Hono {
  const routes = new Hono();
  routes.get('/', (c) => {
    c.header('Cache-Control', 'no-store');
    return c.json<HealthResponse>({ ok: true, version });
  });
  return routes;
}
