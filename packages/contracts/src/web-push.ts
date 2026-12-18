import { z } from 'zod';

/**
 * Dịch vụ push mà Worker được gửi tới (T30). Endpoint do trình duyệt cấp nhưng client gửi lên, nên
 * chỉ nhận HTTPS tới các máy chủ push đã biết: Worker không bao giờ gọi một URL tuỳ ý (SSRF).
 */
const PUSH_HOSTS = [
  /^web\.push\.apple\.com$/u,
  /^[a-z0-9-]+\.push\.apple\.com$/u,
  /^fcm\.googleapis\.com$/u,
  /^updates\.push\.services\.mozilla\.com$/u,
  /^[a-z0-9-]+\.notify\.windows\.com$/u,
];

export function isAllowedPushEndpoint(value: string): boolean {
  // Máy chủ chỉ gồm chữ thường, số, dấu chấm và gạch: không thể có tài khoản hay cổng trong URL.
  const host = /^https:\/\/([a-z0-9.-]+)\/[\x21-\x7e]*$/u.exec(value)?.[1];
  return host !== undefined && PUSH_HOSTS.some((pattern) => pattern.test(host));
}

const base64Url = (bytes: number) =>
  z
    .string()
    .regex(/^[A-Za-z0-9_-]+$/u)
    .length(Math.ceil((bytes * 4) / 3));

/** Đăng ký push của trình duyệt (`PushSubscription.toJSON()`), chỉ các trường cần. */
export const PushSubscriptionInputSchema = z.strictObject({
  endpoint: z.string().max(2048).refine(isAllowedPushEndpoint, 'Dịch vụ push không được hỗ trợ.'),
  keys: z.object({ p256dh: base64Url(65), auth: base64Url(16) }),
});
export type PushSubscriptionInput = z.infer<typeof PushSubscriptionInputSchema>;

export const PushUnsubscribeSchema = z.strictObject({
  endpoint: z.string().max(2048),
});

/** `publicKey: null`: máy chủ chưa cấu hình VAPID, nút bật thông báo bị tắt. */
export const PushConfigSchema = z.strictObject({
  publicKey: z.string().nullable(),
});
export type PushConfig = z.infer<typeof PushConfigSchema>;

/** Nội dung service worker lấy khi nhận push không kèm dữ liệu. `url` luôn là đường dẫn trong app. */
export const PushMessageSchema = z.strictObject({
  title: z.string().min(1).max(80),
  body: z.string().max(200),
  url: z.string().regex(/^\/(?!\/)[^\s\\]*$/u),
  badge: z.int().nonnegative(),
});
export type PushMessage = z.infer<typeof PushMessageSchema>;
