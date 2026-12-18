import { z } from 'zod';

/** Chế độ chạy của Worker. `test` bật endpoint test-only cho e2e; không bao giờ deploy. */
export const WorkerModeSchema = z.enum(['production', 'development', 'test']);

export type WorkerMode = z.infer<typeof WorkerModeSchema>;

/** Chuỗi trống coi như không đặt (wrangler, `.dev.vars` có thể để `KEY=`). */
const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess((v) => (v === '' ? undefined : v), schema.optional());

/**
 * Biến môi trường dạng chuỗi mà Worker cần (wrangler.jsonc `vars`, `.dev.vars`).
 * Binding (ASSETS, RATE_LIMIT_*) không phải dữ liệu nên Worker tự kiểm.
 * Secret của các task sau (TOKEN_ENC_KEY, ...) thêm vào đây khi dùng tới.
 */
export const WorkerVarsSchema = z.object({
  ENV: WorkerModeSchema,
  /**
   * Mở màn thiết lập passkey đầu tiên (T06). Tuỳ chọn: không đặt (hoặc để trống) thì thiết lập bị
   * tắt, nên xoá secret sau khi đã tạo tài khoản. Ít nhất 32 ký tự (`openssl rand -hex 32`).
   */
  SETUP_TOKEN: optional(z.string().min(32).max(256)),
  /*
   * Mã khôi phục (T07). Thiếu một trong ba thì luồng khôi phục tắt (503): không bao giờ chạy mà
   * thiếu Turnstile hay hạn mức theo IP. Site key công khai (wrangler `vars`); hai khoá còn lại là
   * secret Penn tự đặt.
   */
  TURNSTILE_SITE_KEY: optional(z.string().min(1).max(128)),
  TURNSTILE_SECRET: optional(z.string().min(1).max(256)),
  /** Khoá HMAC băm IP cho hạn mức (Penn chốt tên 2026-12-10). Ít nhất 32 ký tự. */
  IP_HASH_KEY: optional(z.string().min(32).max(256)),
  /*
   * Email báo dùng mã (Resend, T07). Thiếu thì việc gửi coi như lỗi: vẫn cho khôi phục và ghi
   * `email_failed` lên MSecurity. `MAIL_TO` là secret vì repo công khai (Penn chọn 2026-12-10).
   */
  RESEND_API_KEY: optional(z.string().min(1).max(256)),
  MAIL_FROM: optional(z.email().max(254)),
  MAIL_TO: optional(z.email().max(254)),
  /**
   * API key cá nhân của intervals.icu (T18), Penn tự đặt. Thiếu hoặc sai định dạng thì không gửi bài
   * và app báo chưa kết nối: kết nối tuỳ chọn không được làm hỏng cả app.
   */
  INTERVALS_API_KEY: optional(
    z
      .string()
      .trim()
      .regex(/^[\x21-\x7e]{8,256}$/),
  ).catch(undefined),
  /*
   * Nhận xét AI qua Cloudflare AI Gateway (T23), hoặc gọi thẳng OpenAI khi chưa có Gateway và
   * `AI_PROVIDER` là `openai/<model>` (T72). Thiếu key thì tắt AI: app vẫn chạy, mọi số vẫn do code
   * tính. Key là secret Penn tự đặt; account và gateway ID không bí mật.
   */
  AI_GATEWAY_ACCOUNT_ID: optional(z.string().regex(/^[a-f0-9]{32}$/u)).catch(undefined),
  AI_GATEWAY_ID: optional(z.string().regex(/^[a-z0-9-]{1,64}$/u)).catch(undefined),
  /** `provider/model` cho endpoint tương thích OpenAI của AI Gateway. */
  AI_PROVIDER: optional(z.string().regex(/^[a-z0-9-]{1,32}\/[A-Za-z0-9._-]{1,96}$/u)).catch(
    undefined,
  ),
  AI_API_KEY: optional(
    z
      .string()
      .trim()
      .regex(/^[\x21-\x7e]{8,512}$/),
  ).catch(undefined),
  /*
   * Web Push (T30). Cặp khoá VAPID P-256 dạng base64url: khoá công khai 65 byte (87 ký tự), khoá bí
   * mật 32 byte (43 ký tự). Thiếu hoặc sai thì tắt thông báo, app vẫn chạy. Khoá bí mật là secret
   * Penn tự đặt; khoá công khai không bí mật.
   */
  VAPID_PUBLIC_KEY: optional(z.string().regex(/^[A-Za-z0-9_-]{87}$/u)).catch(undefined),
  VAPID_PRIVATE_KEY: optional(z.string().regex(/^[A-Za-z0-9_-]{43}$/u)).catch(undefined),
});

export type WorkerVars = z.infer<typeof WorkerVarsSchema>;
