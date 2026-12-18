import { WorkerVarsSchema, err, ok, type Result, type WorkerMode } from '@run-planner/contracts';

/** Cấu hình đã kiểm của Worker, đọc từ `env` ở đầu mỗi request. */
export interface AppConfig {
  readonly mode: WorkerMode;
  readonly rateLimiters: {
    readonly api: RateLimit;
    readonly auth: RateLimit;
  };
  /** D1 (T08). Chỉ dùng qua `createRepos` của `@run-planner/db`. */
  readonly db: D1Database;
  /** R2 chứa file FIT gốc (T69). `null` khi chưa có binding: bỏ file sau khi đọc. */
  readonly fitBucket: R2Bucket | null;
  /** Mở thiết lập passkey đầu tiên (T06); không đặt thì thiết lập bị tắt. */
  readonly setupToken: string | undefined;
  /** Luồng mã khôi phục (T07). `null` khi thiếu cấu hình: luồng tắt. */
  readonly recovery: RecoveryConfig | null;
  /** Resend (T07). `null` khi thiếu cấu hình: gửi email coi như lỗi. */
  readonly mail: MailConfig | null;
  /** API key intervals.icu (T18). `null`: không gửi bài. */
  readonly intervalsApiKey: string | null;
  /** AI Gateway (T23). `null`: không gọi AI, màn đánh giá báo chưa cấu hình. */
  readonly ai: AiConfig | null;
  /** Khoá VAPID cho Web Push (T30). `null`: thông báo tắt. */
  readonly push: { readonly publicKey: string; readonly privateKey: string } | null;
}

/** Model mặc định khi Penn chưa đặt `AI_PROVIDER` (AI chọn, Penn đổi được). */
export const DEFAULT_AI_MODEL = 'anthropic/claude-sonnet-5-5';

export interface AiConfig {
  /** `null` cả hai: chưa có AI Gateway, gọi thẳng OpenAI (T72). */
  readonly accountId: string | null;
  readonly gatewayId: string | null;
  readonly apiKey: string;
  readonly model: string;
}

export interface RecoveryConfig {
  readonly turnstileSiteKey: string;
  readonly turnstileSecret: string;
  readonly ipHashKey: string;
}

export interface MailConfig {
  readonly resendApiKey: string;
  readonly from: string;
  readonly to: string;
}

const isR2 = (value: unknown): value is R2Bucket =>
  typeof value === 'object' &&
  value !== null &&
  typeof (value as { put?: unknown }).put === 'function' &&
  typeof (value as { head?: unknown }).head === 'function';

const isD1 = (value: unknown): value is D1Database =>
  typeof value === 'object' &&
  value !== null &&
  typeof (value as { prepare?: unknown }).prepare === 'function' &&
  typeof (value as { batch?: unknown }).batch === 'function';

const isRateLimit = (value: unknown): value is RateLimit =>
  typeof value === 'object' &&
  value !== null &&
  typeof (value as { limit?: unknown }).limit === 'function';

/**
 * Kiểm biến môi trường và binding. Sai hay thiếu thì trả danh sách tên trường lỗi (không kèm
 * giá trị, vì có thể là secret) để request bị từ chối: không bao giờ ngầm coi là `test`.
 */
export function parseEnv(env: Env): Result<AppConfig, readonly string[]> {
  const issues: string[] = [];
  const vars = WorkerVarsSchema.safeParse(env);
  if (!vars.success) issues.push(...vars.error.issues.map((issue) => issue.path.join('.')));
  if (!isRateLimit(env.RATE_LIMIT_API)) issues.push('RATE_LIMIT_API');
  if (!isRateLimit(env.RATE_LIMIT_AUTH)) issues.push('RATE_LIMIT_AUTH');
  if (!isD1(env.DB)) issues.push('DB');
  if (!vars.success || issues.length > 0) return err(issues);
  const v = vars.data;
  return ok({
    mode: v.ENV,
    rateLimiters: { api: env.RATE_LIMIT_API, auth: env.RATE_LIMIT_AUTH },
    db: env.DB,
    fitBucket: isR2(env.FIT_BUCKET) ? env.FIT_BUCKET : null,
    setupToken: v.SETUP_TOKEN,
    recovery:
      v.TURNSTILE_SITE_KEY && v.TURNSTILE_SECRET && v.IP_HASH_KEY
        ? {
            turnstileSiteKey: v.TURNSTILE_SITE_KEY,
            turnstileSecret: v.TURNSTILE_SECRET,
            ipHashKey: v.IP_HASH_KEY,
          }
        : null,
    mail:
      v.RESEND_API_KEY && v.MAIL_FROM && v.MAIL_TO
        ? { resendApiKey: v.RESEND_API_KEY, from: v.MAIL_FROM, to: v.MAIL_TO }
        : null,
    intervalsApiKey: v.INTERVALS_API_KEY ?? null,
    ai: aiConfig(v.AI_API_KEY, v.AI_GATEWAY_ACCOUNT_ID, v.AI_GATEWAY_ID, v.AI_PROVIDER),
    push:
      v.VAPID_PUBLIC_KEY && v.VAPID_PRIVATE_KEY
        ? { publicKey: v.VAPID_PUBLIC_KEY, privateKey: v.VAPID_PRIVATE_KEY }
        : null,
  });
}

/**
 * Có Gateway thì đi qua Gateway với mọi nhà cung cấp. Chưa có Gateway thì chỉ gọi thẳng khi
 * `AI_PROVIDER` là `openai/<model>` (T72); thiếu thì coi như chưa cấu hình AI.
 */
function aiConfig(
  apiKey: string | undefined,
  accountId: string | undefined,
  gatewayId: string | undefined,
  provider: string | undefined,
): AiConfig | null {
  if (!apiKey) return null;
  const model = provider?.trim() || DEFAULT_AI_MODEL;
  if (accountId && gatewayId) return { accountId, gatewayId, apiKey, model };
  return /^openai\/[A-Za-z0-9._-]+$/.test(model)
    ? { accountId: null, gatewayId: null, apiKey, model }
    : null;
}
