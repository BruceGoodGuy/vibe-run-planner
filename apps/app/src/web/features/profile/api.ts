import {
  PlanReadinessResultSchema,
  SyncStatusSchema,
  type ProfilePatch,
} from '@run-planner/contracts';
import { withPlanAttempt } from '../../lib/plan-attempt';

type ResponseSchema<T> = {
  safeParse(data: unknown): { success: true; data: T } | { success: false };
};

async function request<T>(path: string, schema: ResponseSchema<T>, init: RequestInit) {
  try {
    const response = await fetch(path, { ...init, credentials: 'same-origin' });
    if (response.status === 401) return { error: 'Phiên đã hết hạn. Hãy đăng nhập lại.' };
    if (response.status === 400) return { error: 'Hãy kiểm tra lại các mục vừa nhập.' };
    if (response.status === 404 && init.method === 'PATCH') {
      return { error: 'Không tìm thấy buổi chạy đã đồng bộ có mã này.' };
    }
    if (response.ok) {
      const parsed = schema.safeParse(await response.json());
      if (parsed.success) return { data: parsed.data };
    }
  } catch {
    // Không hiển thị dữ liệu phản hồi hoặc chi tiết kết nối.
  }
  return { error: 'Chưa thực hiện được yêu cầu. Hãy thử lại.' };
}

export const ONBOARDING_PATH = '/onboarding';

export const profileApi = {
  get(attemptId: string, signal: AbortSignal) {
    return request(
      withPlanAttempt('/api/profile/plan-data', attemptId),
      PlanReadinessResultSchema,
      {
        signal,
      },
    );
  },
  save(attemptId: string, input: ProfilePatch) {
    return request(withPlanAttempt('/api/profile', attemptId), PlanReadinessResultSchema, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
  },
  syncStatus(signal: AbortSignal) {
    return request('/api/sync/status', SyncStatusSchema, { signal });
  },
};
