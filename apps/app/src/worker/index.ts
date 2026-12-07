// Composition root: gắn middleware, route và các phụ thuộc (ARCHITECTURE §3).
import { Hono } from 'hono';
import { version } from '../../package.json';
import type { AppEnv } from './lib/app-env';
import { apiError } from './lib/errors';
import { denyAllSessions } from './lib/session';
import { originCheck } from './middleware/origin-check';
import { rateLimit } from './middleware/rate-limit';
import { requestContext } from './middleware/request-context';
import { requireSession } from './middleware/require-session';
import { securityHeaders } from './middleware/security-headers';
import { healthRoutes } from './modules/health';
import { testSupportRoutes } from './modules/test-support';

const app = new Hono<AppEnv>();

// Thứ tự có chủ đích: header bảo mật bọc ngoài cùng (cả response lỗi) → requestId, log,
// kiểm env → CSRF → rate limit → phiên. T06 thay denyAllSessions bằng repository D1.
app.use('*', securityHeaders());
app.use('*', requestContext());
app.use('*', originCheck());
app.use('/api/*', rateLimit());
app.use('/api/*', requireSession({ verifier: denyAllSessions }));

app.route('/api/health', healthRoutes({ version }));
app.route('/api/__test__', testSupportRoutes());

app.all('/api/*', (c) => apiError(c, 404, 'not_found', 'Không tìm thấy'));
// Mọi thứ khác là file tĩnh hoặc SPA (run_worker_first: true).
app.all('*', (c) => c.env.ASSETS.fetch(c.req.raw));

app.onError((error, c) => {
  // Chỉ log tên lỗi; không log message/stack vì có thể chứa dữ liệu người dùng.
  const fields = { name: error.name };
  if (c.get('log')) c.var.log.error('unhandled_error', fields);
  else console.error(JSON.stringify({ level: 'error', event: 'unhandled_error', ...fields }));
  return apiError(c, 500, 'internal', 'Lỗi máy chủ');
});

export default app;
