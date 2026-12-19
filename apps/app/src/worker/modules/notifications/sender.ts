import type { StoredPushSubscription } from '@run-planner/db';
import { isAllowedPushEndpoint } from '@run-planner/contracts';
import { vapidAuthorization } from './vapid';

export type PushOutcome = 'sent' | 'gone' | 'failed';

/** Giữ thông báo tối đa 12 giờ khi máy đang tắt; quá hạn thì bỏ (nhắc bài buổi sáng đã cũ). */
const PUSH_TTL_S = 12 * 60 * 60;
const TIMEOUT_MS = 10_000;

/**
 * Gửi một push không kèm nội dung. 404/410: đăng ký đã chết, cần xoá. Không bao giờ ghi endpoint
 * vào log: nó là URL bí mật cho phép gửi thông báo tới máy.
 */
export async function sendPush(
  fetcher: typeof fetch,
  subscription: StoredPushSubscription,
  vapid: { publicKey: string; key: CryptoKey },
  nowMs: number,
): Promise<PushOutcome> {
  // Kiểm lại ở đây: dữ liệu cũ trong D1 không được biến Worker thành công cụ gọi URL tuỳ ý.
  if (!isAllowedPushEndpoint(subscription.endpoint)) return 'gone';
  try {
    const response = await fetcher(subscription.endpoint, {
      method: 'POST',
      headers: {
        Authorization: await vapidAuthorization(
          subscription.endpoint,
          vapid.publicKey,
          vapid.key,
          nowMs,
        ),
        TTL: String(PUSH_TTL_S),
        Urgency: 'normal',
        'Content-Length': '0',
      },
      redirect: 'manual',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (response.status === 404 || response.status === 410) return 'gone';
    return response.ok ? 'sent' : 'failed';
  } catch {
    return 'failed';
  }
}
