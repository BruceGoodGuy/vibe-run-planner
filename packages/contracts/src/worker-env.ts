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
  /**
   * Mở màn thiết lập passkey đầu tiên (T06). Tuỳ chọn: không đặt (hoặc để trống) thì thiết lập bị
   * tắt, nên xoá secret sau khi đã tạo tài khoản. Ít nhất 32 ký tự (`openssl rand -hex 32`).
   */
  SETUP_TOKEN: z.preprocess(
    (v) => (v === '' ? undefined : v),
    z.string().min(32).max(256).optional(),
  ),
});

export type WorkerVars = z.infer<typeof WorkerVarsSchema>;
