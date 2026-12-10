// Composition root: gắn middleware, route và các phụ thuộc (ARCHITECTURE §3).
import { simpleWebAuthn } from '@run-planner/adapters';
import { createRepos } from '@run-planner/db';
import { Hono, type Context } from 'hono';
import { version } from '../../package.json';
import type { AppEnv } from './lib/app-env';
import { apiError } from './lib/errors';
import { originCheck } from './middleware/origin-check';
import { rateLimit } from './middleware/rate-limit';
import { requestContext } from './middleware/request-context';
import { requireSession } from './middleware/require-session';
import { securityHeaders } from './middleware/security-headers';
import {
  accountRoutes,
  authRoutes,
  createAuthService,
  d1SessionVerifier,
  type AuthStore,
  type Clock,
  type PasskeyCeremony,
  type RandomSource,
} from './modules/auth';
import { healthRoutes } from './modules/health';
import { syncRoutes } from './modules/sync';
import { testSupportRoutes } from './modules/test-support';

/** Phụ thuộc bên ngoài của app; test thay bằng bản giả (đồng hồ, byte ngẫu nhiên, WebAuthn). */
export interface AppDeps {
  readonly clock: Clock;
  readonly random: RandomSource;
  readonly newId: () => string;
  readonly ceremony: PasskeyCeremony;
}

export const realDeps = (): AppDeps => ({
  clock: { nowMs: () => Date.now() },
  random: { bytes: (n) => crypto.getRandomValues(new Uint8Array(n)) },
  newId: () => crypto.randomUUID(),
  ceremony: simpleWebAuthn() satisfies PasskeyCeremony,
});

export function createApp(deps: AppDeps = realDeps()): Hono<AppEnv> {
  const app = new Hono<AppEnv>();

  // Repository gắn với D1 của request: mọi dữ liệu cá nhân chỉ đi qua `forUser(userId)`.
  const reposFor = (c: Context<AppEnv>) =>
    createRepos(c.var.config.db, {
      now: () => new Date(deps.clock.nowMs()).toISOString(),
      newId: deps.newId,
    });
  const storeFor = (c: Context<AppEnv>): AuthStore => {
    const repos = reposFor(c);
    return { lookup: repos.authLookup, forUser: (userId) => repos.forUser(userId) };
  };
  const serviceFor = (c: Context<AppEnv>) =>
    createAuthService({
      store: storeFor(c),
      ceremony: deps.ceremony,
      clock: deps.clock,
      random: deps.random,
      newId: deps.newId,
      setupToken: c.var.config.setupToken,
    });

  // Thứ tự có chủ đích: header bảo mật bọc ngoài cùng (cả response lỗi) → requestId, log,
  // kiểm env → CSRF → rate limit → phiên.
  app.use('*', securityHeaders());
  app.use('*', requestContext());
  app.use('*', originCheck());
  app.use('/api/*', rateLimit());
  app.use(
    '/api/*',
    requireSession({ verifierFor: (c) => d1SessionVerifier(storeFor(c), deps.clock) }),
  );

  app.route('/api/health', healthRoutes({ version }));
  app.route('/api/auth', authRoutes({ serviceFor }));
  app.route('/api/account', accountRoutes({ serviceFor }));
  app.route(
    '/api/sync',
    syncRoutes((c, userId) => reposFor(c).forUser(userId).syncState),
  );
  app.route('/api/__test__', testSupportRoutes({ serviceFor }));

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

  return app;
}

export default createApp();
