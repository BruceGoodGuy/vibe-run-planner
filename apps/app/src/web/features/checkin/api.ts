import {
  CheckinSavedSchema,
  CheckinViewSchema,
  PendingCheckinsSchema,
  ShoeWearSchema,
  type CheckinRequest,
  type ShoeCreate,
} from '@run-planner/contracts';

type ResponseSchema<T> = {
  safeParse(data: unknown): { success: true; data: T } | { success: false };
};

type Outcome<T> = { data: T; error?: undefined } | { data?: undefined; error: string };

async function request<T>(path: string, schema: ResponseSchema<T>, init: RequestInit = {}) {
  try {
    const response = await fetch(path, {
      ...init,
      credentials: 'same-origin',
      headers: init.body ? { 'Content-Type': 'application/json' } : undefined,
    });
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
    );
  },
  pending(signal?: AbortSignal) {
    return request('/api/checkins/pending', PendingCheckinsSchema, { signal });
  },
  createShoe(body: ShoeCreate) {
    return request('/api/shoes', ShoeWearSchema, { method: 'POST', body: JSON.stringify(body) });
  },
};
