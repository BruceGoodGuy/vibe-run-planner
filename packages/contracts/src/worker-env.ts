import { z } from 'zod';

/** Chế độ chạy của Worker. `test` bật endpoint test-only cho e2e; không bao giờ deploy. */
export const WorkerModeSchema = z.enum(['production', 'development', 'test']);

export type WorkerMode = z.infer<typeof WorkerModeSchema>;

/**
 * Biến môi trường dạng chuỗi mà Worker cần (wrangler.jsonc `vars`, `.dev.vars`).
 * Binding (ASSETS, RATE_LIMIT_*) không phải dữ liệu nên Worker tự kiểm.
 * Secret của các task sau (SETUP_TOKEN, TOKEN_ENC_KEY, ...) thêm vào đây khi dùng tới.
 */
export const WorkerVarsSchema = z.object({
  ENV: WorkerModeSchema,
});

export type WorkerVars = z.infer<typeof WorkerVarsSchema>;
