import {
  CheckinSavedSchema,
  CheckinViewSchema,
  PendingCheckinsSchema,
  ShoeWearSchema,
  type CheckinRequest,
  type ShoeCreate,
} from '@run-planner/contracts';
import { outcomeForStatus, type QueuedCheckin, type SendOutcome } from './checkin-queue';

type ResponseSchema<T> = {
  safeParse(data: unknown): { success: true; data: T } | { success: false };
};

type Outcome<T> =
  | { data: T; error?: undefined; offline?: undefined }
  | { data?: undefined; error: string; offline?: boolean };

async function request<T>(
  path: string,
  schema: ResponseSchema<T>,
  init: RequestInit = {},
  headers: Record<string, string> = {},
): Promise<Outcome<T>> {
  let response: Response;
  try {
    response = await fetch(path, {
      ...init,
      credentials: 'same-origin',
      headers: init.body ? { 'Content-Type': 'application/json', ...headers } : undefined,
    });
  } catch {
    // Không tới được máy chủ: không hiển thị chi tiết kết nối.
    return { error: 'Chưa thực hiện được yêu cầu. Hãy thử lại.', offline: true };
  }
  try {
    if (response.status === 401) return { error: 'Phiên đã hết hạn. Hãy đăng nhập lại.' };
    if (response.status === 404) return { error: 'Không tìm thấy buổi chạy hoặc đôi giày.' };
    if (response.status === 400) return { error: 'Hãy kiểm tra lại các mục vừa nhập.' };
    if (response.ok) {
      const parsed = schema.safeParse(await response.json());
      if (parsed.success) return { data: parsed.data };
    }
  } catch {
    // Không hiển thị chi tiết kết nối.
  }
  return { error: 'Chưa thực hiện được yêu cầu. Hãy thử lại.' } satisfies Outcome<T>;
}

export const checkinApi = {
  view(activityId: string, signal?: AbortSignal) {
    return request(`/api/activities/${encodeURIComponent(activityId)}/checkin`, CheckinViewSchema, {
      signal,
    });
  },
  save(activityId: string, body: CheckinRequest) {
    return request(
      `/api/activities/${encodeURIComponent(activityId)}/checkin`,
      CheckinSavedSchema,
      { method: 'POST', body: JSON.stringify(body) },
      { 'Idempotency-Key': body.clientId },
    );
  },
  /** Gửi lại một check-in trong hàng đợi offline; chỉ cần biết kết quả theo mã HTTP. */
  async resend(item: QueuedCheckin): Promise<SendOutcome> {
    try {
      const response = await fetch(
        `/api/activities/${encodeURIComponent(item.activityId)}/checkin`,
        {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json', 'Idempotency-Key': item.body.clientId },
          body: JSON.stringify(item.body),
        },
      );
      return outcomeForStatus(response.status);
    } catch {
      return 'retry';
    }
  },
  pending(signal?: AbortSignal) {
    return request('/api/checkins/pending', PendingCheckinsSchema, { signal });
  },
  createShoe(body: ShoeCreate) {
    return request('/api/shoes', ShoeWearSchema, { method: 'POST', body: JSON.stringify(body) });
  },
};
