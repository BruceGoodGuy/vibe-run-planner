import { WorkerVarsSchema, err, ok, type Result, type WorkerMode } from '@run-planner/contracts';

/** Cấu hình đã kiểm của Worker, đọc từ `env` ở đầu mỗi request. */
export interface AppConfig {
  readonly mode: WorkerMode;
  readonly rateLimiters: {
    readonly api: RateLimit;
    readonly auth: RateLimit;
  };
}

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
  if (!vars.success || issues.length > 0) return err(issues);
  return ok({
    mode: vars.data.ENV,
    rateLimiters: { api: env.RATE_LIMIT_API, auth: env.RATE_LIMIT_AUTH },
  });
}
