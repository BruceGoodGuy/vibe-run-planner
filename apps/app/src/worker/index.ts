// Composition root: gắn route và các phụ thuộc (ARCHITECTURE §3).
import type { ApiError } from '@run-planner/contracts';
import { Hono } from 'hono';
import { version } from '../../package.json';
import { healthRoutes } from './modules/health';

const app = new Hono<{ Bindings: Env }>();

app.route('/api/health', healthRoutes({ version }));

app.notFound((c) =>
  c.json<ApiError>({ error: { code: 'not_found', message: 'Không tìm thấy' } }, 404),
);

app.onError((error, c) => {
  // Chỉ log tên lỗi; không log message/stack vì có thể chứa dữ liệu người dùng.
  console.error(JSON.stringify({ level: 'error', event: 'unhandled_error', name: error.name }));
  return c.json<ApiError>({ error: { code: 'internal', message: 'Lỗi máy chủ' } }, 500);
});

export default app;
