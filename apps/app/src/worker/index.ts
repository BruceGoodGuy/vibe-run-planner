// Composition root: gắn middleware, route và các phụ thuộc (ARCHITECTURE §3).
import {
  aiGatewayReviewWriter,
  fitsdkDecoder,
  intervalsSyncSource,
  intervalsWorkoutSink,
  resendMailer,
  simpleWebAuthn,
  turnstileSiteverify,
} from '@run-planner/adapters';
import { err, ok } from '@run-planner/contracts';
import { createRepos } from '@run-planner/db';
import { Hono, type Context } from 'hono';
import { version } from '../../package.json';
import type { AppEnv } from './lib/app-env';
import { parseEnv, type AppConfig } from './lib/env';
import { apiError } from './lib/errors';
import { withHeaders } from './lib/http';
import { createLogger, type Logger } from './lib/log';
import { staticCacheControl } from './lib/static-cache';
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
  TURNSTILE_ACTION,
  type AuthStore,
  type Clock,
  type Mailer,
  type PasskeyCeremony,
  type RandomSource,
  type TurnstileVerifier,
} from './modules/auth';
import { activityReviewRoutes, createActivityReviewService } from './modules/activity-review';
import { createProposalsService, proposalsRoutes } from './modules/proposals';
import { aiReviewRoutes, createAiReviewService } from './modules/ai-review';
import { checkinRoutes, createAnalysisService, createCheckinService } from './modules/analysis';
import { crazyPreviewRoutes, planCheckRoutes } from './modules/engine';
import { healthRoutes } from './modules/health';
import { createInsightsService, insightsRoutes } from './modules/insights';
import { createNotificationsService, notificationsRoutes } from './modules/notifications';
import { createPlansService, plansRoutes } from './modules/plans';
import {
  calendarNow,
  createProfileService,
  profileRoutes,
  type ProfileServiceFor,
} from './modules/profile';
import {
  createRouteReader,
  createScheduledSync,
  r2BlobStore,
  createWorkoutPush,
  syncRoutes,
  type ActivitySource,
  type HealthSource,
  type WorkoutSink,
} from './modules/sync';
import {
  noBlobStore,
  testCrazyPreviewSources,
  testPlanCheckSources,
  testReviewWriter,
  testSupportRoutes,
  testSyncSource,
  testWorkoutSink,
} from './modules/test-support';

/** Phụ thuộc bên ngoài của app; test thay bằng bản giả (đồng hồ, byte ngẫu nhiên, WebAuthn). */
export interface AppDeps {
  readonly clock: Clock;
  readonly random: RandomSource;
  readonly newId: () => string;
  readonly ceremony: PasskeyCeremony;
  /** HTTP ra ngoài (Turnstile Siteverify, Resend). Test thay bằng bản giả. */
  readonly fetcher: typeof fetch;
}

/** Thiếu cấu hình Resend: coi như gửi lỗi để MSecurity cảnh báo (Penn duyệt T07). */
const unconfiguredMailer: Mailer = { notifyRecovery: () => Promise.resolve(err('email_failed')) };

export const realDeps = (): AppDeps => ({
  clock: { nowMs: () => Date.now() },
  random: { bytes: (n) => crypto.getRandomValues(new Uint8Array(n)) },
  newId: () => crypto.randomUUID(),
  ceremony: simpleWebAuthn() satisfies PasskeyCeremony,
  fetcher: (input, init) => fetch(input, init),
});

const reposOf = (config: AppConfig, deps: AppDeps) =>
  createRepos(config.db, {
    now: () => new Date(deps.clock.nowMs()).toISOString(),
    newId: deps.newId,
  });

/**
 * Gửi bài tới intervals.icu (T18). Key thuộc về một người nên chỉ dùng khi app có đúng một người
 * dùng, và chỉ ở production để plan thử trên máy không lên lịch thật.
 */
async function workoutPush(config: AppConfig, deps: AppDeps, userId: string, log: Logger) {
  const repos = reposOf(config, deps);
  let sink: WorkoutSink | null = null;
  if (config.mode === 'test') sink = testWorkoutSink;
  else if (
    config.mode === 'production' &&
    config.intervalsApiKey &&
    (await repos.authLookup.soleUserId()) === userId
  )
    sink = intervalsWorkoutSink({ apiKey: config.intervalsApiKey, fetcher: deps.fetcher });
  return createWorkoutPush({
    store: repos.forUser(userId).workoutPush,
    sink,
    today: () => calendarNow(deps.clock).today,
    nowMs: () => deps.clock.nowMs(),
    log,
  });
}

/**
 * Kéo buổi chạy và sức khoẻ từ intervals.icu (T62). Như gửi bài: key thuộc về một người nên chỉ
 * chạy khi app có đúng một người dùng. `null` khi chưa cấu hình nguồn.
 */
async function pullSync(config: AppConfig, deps: AppDeps, userId: string, log: Logger) {
  const repos = reposOf(config, deps);
  let source: (ActivitySource & HealthSource) | null = null;
  if (config.mode === 'test') source = testSyncSource;
  else if (
    config.mode === 'production' &&
    config.intervalsApiKey &&
    (await repos.authLookup.soleUserId()) === userId
  )
    source = intervalsSyncSource({ apiKey: config.intervalsApiKey, fetcher: deps.fetcher });
  if (source === null) return null;
  const run = createScheduledSync({
    userId,
    stores: { forUser: (id) => repos.forUser(id) },
    activities: source,
    health: source,
    blobs: config.fitBucket ? r2BlobStore(config.fitBucket) : noBlobStore,
    log,
    routeFromFit: createRouteReader((bytes) => fitsdkDecoder().decodeWithRoute(bytes)),
  });
  return () => run(deps.clock.nowMs());
}

/** Web Push của một người dùng (T30), dùng chung cho route và cron. */
function notificationsOf(config: AppConfig, deps: AppDeps, userId: string, log: Logger) {
  const repos = reposOf(config, deps).forUser(userId);
  return createNotificationsService({
    repo: repos.pushSubscriptions,
    pendingCheckins: (from, limit) => repos.checkins.pending(from, limit),
    today: () => calendarNow(deps.clock).today,
    nowMs: () => deps.clock.nowMs(),
    vapid: config.push,
    fetcher: deps.fetcher,
    log,
  });
}

/** Lượt cron lúc 23:00 UTC, tức 6:00 giờ Việt Nam: gửi nhắc bài hôm nay. */
export const isMorningReminderRun = (scheduledTime: number) => {
  const at = new Date(scheduledTime);
  return at.getUTCHours() === 23 && at.getUTCMinutes() < 30;
};

/**
 * Cron mỗi 30 phút: nhắc bài lúc 6:00 (T30), gửi bài vừa vào cửa sổ 14 ngày, thử lại bài lỗi, rồi
 * kéo dữ liệu mới; có buổi chạy mới chưa check-in thì gửi nhắc check-in.
 */
export function createScheduled(deps: AppDeps = realDeps()) {
  return async (env: Env, scheduledTime = deps.clock.nowMs()): Promise<void> => {
    const log = createLogger(`cron-${deps.newId()}`);
    const config = parseEnv(env);
    if (!config.ok) return log.error('misconfigured', { fields: config.error });
    if (!config.value.intervalsApiKey && !config.value.push) return;
    const userId = await reposOf(config.value, deps).authLookup.soleUserId();
    if (userId === null) return log.warn('workout_push_no_owner');
    const notifications = notificationsOf(config.value, deps, userId, log);
    if (isMorningReminderRun(scheduledTime)) await notifications.remindWorkout();
    if (!config.value.intervalsApiKey) return;
    await (await workoutPush(config.value, deps, userId, log)).run();
    const pull = await pullSync(config.value, deps, userId, log);
    if (!pull) return;
    const before = await notifications.pendingCheckinIds();
    await pull();
    const after = await notifications.pendingCheckinIds();
    if (after.some((id) => !before.includes(id))) await notifications.notify('checkin');
  };
}

export function createApp(deps: AppDeps = realDeps()): Hono<AppEnv> {
  const app = new Hono<AppEnv>();

  // Repository gắn với D1 của request: mọi dữ liệu cá nhân chỉ đi qua `forUser(userId)`.
  const reposFor = (c: Context<AppEnv>) => reposOf(c.var.config, deps);
  const pushFor = (c: Context<AppEnv>, userId: string) =>
    workoutPush(c.var.config, deps, userId, c.var.log);
  const storeFor = (c: Context<AppEnv>): AuthStore => {
    const repos = reposFor(c);
    return { lookup: repos.authLookup, forUser: (userId) => repos.forUser(userId) };
  };
  const profileFor: ProfileServiceFor = (c, userId) =>
    createProfileService(reposFor(c).forUser(userId).planProfile, deps.clock);
  const plansFor = (c: Context<AppEnv>, userId: string) =>
    createPlansService(
      reposFor(c).forUser(userId).plans,
      profileFor(c, userId).inspect,
      () => calendarNow(deps.clock).today,
      userId,
    );
  const checkinFor = (c: Context<AppEnv>, userId: string) => {
    const repos = reposFor(c).forUser(userId);
    const analysis = createAnalysisService(repos);
    return createCheckinService({
      checkins: repos.checkins,
      shoes: repos.shoes,
      proposals: repos.proposals,
      refresh: async (activityId, asOf) => {
        const result = await analysis.refresh(activityId, { asOf });
        if (!result.ok) return result;
        const { sessionRpe } = result.value;
        return ok(sessionRpe.status === 'ok' ? sessionRpe.value : null);
      },
      easyInsteadOfHard: () => plansFor(c, userId).easyInsteadOfHard(),
      clock: {
        now: () => calendarNow(deps.clock).now,
        today: () => calendarNow(deps.clock).today,
      },
      warn: (event, fields) => c.var.log.warn(event, fields),
    });
  };
  const serviceFor = (c: Context<AppEnv>) => {
    const { recovery, mail, mode } = c.var.config;
    return createAuthService({
      store: storeFor(c),
      ceremony: deps.ceremony,
      clock: deps.clock,
      random: deps.random,
      newId: deps.newId,
      setupToken: c.var.config.setupToken,
      recovery: recovery && {
        // Hostname của widget phải là host đang phục vụ app (Siteverify trả về để so).
        turnstile: turnstileSiteverify({
          secret: recovery.turnstileSecret,
          hostname: new URL(c.req.url).hostname,
          action: TURNSTILE_ACTION,
          mode,
          fetcher: deps.fetcher,
        }) satisfies TurnstileVerifier,
        ipHashKey: recovery.ipHashKey,
      },
      mailer: mail
        ? (resendMailer({
            apiKey: mail.resendApiKey,
            from: mail.from,
            to: mail.to,
            fetcher: deps.fetcher,
          }) satisfies Mailer)
        : unconfiguredMailer,
    });
  };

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
  app.route('/api/profile', profileRoutes(profileFor));
  app.route(
    '/api/sync',
    syncRoutes(
      (c, userId) => reposFor(c).forUser(userId).syncState,
      pushFor,
      (c, userId) => pullSync(c.var.config, deps, userId, c.var.log),
    ),
  );
  app.route(
    '/api/plan-check',
    planCheckRoutes((c, userId) =>
      c.var.config.mode === 'test' ? testPlanCheckSources : profileFor(c, userId),
    ),
  );
  app.route(
    '/api/plans/crazy',
    crazyPreviewRoutes(async (c, userId) => {
      if (c.var.config.mode === 'test') {
        const { race } = await reposFor(c).forUser(userId).planProfile.readItems();
        if (!race) return testCrazyPreviewSources;
      }
      return profileFor(c, userId);
    }),
  );
  app.route(
    '/api/plans',
    plansRoutes(plansFor, (c, userId) => {
      const { mode, intervalsApiKey } = c.var.config;
      if (mode === 'test' || intervalsApiKey)
        c.executionCtx.waitUntil(pushFor(c, userId).then((push) => push.run()));
    }),
  );
  app.route(
    '/api/insights',
    insightsRoutes((c, userId) => {
      const repos = reposFor(c).forUser(userId);
      const profile = profileFor(c, userId);
      return createInsightsService({
        today: () => calendarNow(deps.clock).today,
        activities: repos.activities,
        healthDaily: repos.healthDaily,
        profile: () => profile.inspect(undefined),
        plans: plansFor(c, userId),
      });
    }),
  );
  app.route(
    '/api/proposals',
    proposalsRoutes((c, userId) =>
      createProposalsService({
        proposals: reposFor(c).forUser(userId).proposals,
        plans: plansFor(c, userId),
        readiness: {
          today: () => calendarNow(deps.clock).today,
          health: (from, to) => reposFor(c).forUser(userId).healthDaily.listBetween(from, to),
          easyInsteadOfHard: (window) => plansFor(c, userId).easyInsteadOfHard(window),
          createIfNoPending: (input) =>
            reposFor(c).forUser(userId).proposals.createRuleIfNoPending(input),
        },
        onApplied: () => {
          const { mode, intervalsApiKey } = c.var.config;
          if (mode === 'test' || intervalsApiKey)
            c.executionCtx.waitUntil(pushFor(c, userId).then((push) => push.run()));
        },
      }),
    ),
  );
  app.route(
    '/api/push',
    notificationsRoutes((c, userId) => notificationsOf(c.var.config, deps, userId, c.var.log)),
  );
  app.route('/api', checkinRoutes(checkinFor));
  app.route(
    '/api',
    activityReviewRoutes((c, userId) => {
      const repos = reposFor(c).forUser(userId);
      return createActivityReviewService({
        now: () => new Date(deps.clock.nowMs()).toISOString(),
        activities: repos.activities,
        healthDaily: repos.healthDaily,
      });
    }),
  );
  app.route(
    '/api',
    aiReviewRoutes((c, userId) => {
      const repos = reposFor(c).forUser(userId);
      const { mode, ai } = c.var.config;
      const writer =
        mode === 'test'
          ? testReviewWriter
          : ai && aiGatewayReviewWriter({ ...ai, fetcher: deps.fetcher });
      return createAiReviewService({
        now: () => new Date(deps.clock.nowMs()).toISOString(),
        writer,
        activities: repos.activities,
        insights: repos.insights,
      });
    }),
  );
  app.route(
    '/api/__test__',
    testSupportRoutes({
      serviceFor,
      planTraining: {
        clock: deps.clock,
        repoFor: (c, userId) => reposFor(c).forUser(userId),
        servicesFor: (c, userId) => ({
          profile: profileFor(c, userId),
          plans: plansFor(c, userId),
          planEdits: plansFor(c, userId),
          checkin: checkinFor(c, userId),
        }),
      },
    }),
  );

  app.all('/api/*', (c) => apiError(c, 404, 'not_found', 'Không tìm thấy'));
  // Mọi thứ khác là file tĩnh hoặc SPA (run_worker_first: true).
  app.all('*', async (c) => {
    const res = await c.env.ASSETS.fetch(c.req.raw);
    const cacheControl = staticCacheControl(
      c.req.path,
      res.status,
      res.headers.get('Content-Type'),
    );
    if (cacheControl !== null) return withHeaders(res, { 'Cache-Control': cacheControl });
    // 304: bỏ header để trình duyệt giữ chính sách cache của bản đã lưu.
    const copy = new Response(res.body, res);
    copy.headers.delete('Cache-Control');
    return copy;
  });

  app.onError((error, c) => {
    // Chỉ log tên lỗi; không log message/stack vì có thể chứa dữ liệu người dùng.
    const fields = { name: error.name };
    if (c.get('log')) c.var.log.error('unhandled_error', fields);
    else console.error(JSON.stringify({ level: 'error', event: 'unhandled_error', ...fields }));
    return apiError(c, 500, 'internal', 'Lỗi máy chủ');
  });

  return app;
}

const app = createApp();
const scheduled = createScheduled();

export default {
  fetch: app.fetch,
  scheduled: (event, env) => scheduled(env, event.scheduledTime),
} satisfies ExportedHandler<Env>;
