// Chỉ dùng trong test: app Hono nhỏ đã có requestContext, để thử từng middleware riêng.
import { Hono, type MiddlewareHandler } from 'hono';
import type { AppEnv } from '../lib/app-env';
import { requestContext } from '../middleware/request-context';

export function appWith(middleware: MiddlewareHandler<AppEnv>): Hono<AppEnv> {
  const app = new Hono<AppEnv>();
  app.use('*', requestContext());
  app.use('*', middleware);
  app.all('*', (c) => c.json({ reached: true, session: c.get('session') ?? null }));
  return app;
}
