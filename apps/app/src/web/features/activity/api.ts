import {
  ActivityHistorySchema,
  ActivityReviewSchema,
  type ActivityHistory,
  type ActivityReview,
} from '@run-planner/contracts';

export async function fetchActivityReview(
  activityId: string,
  signal?: AbortSignal,
): Promise<{ data: ActivityReview } | { error: string }> {
  try {
    const response = await fetch(`/api/activities/${encodeURIComponent(activityId)}`, {
      credentials: 'same-origin',
      signal,
    });
    if (response.status === 404) return { error: 'Không tìm thấy buổi chạy.' };
    if (response.status === 401) return { error: 'Phiên đã hết hạn. Hãy đăng nhập lại.' };
    if (response.ok) {
      const parsed = ActivityReviewSchema.safeParse(await response.json());
      if (parsed.success) return { data: parsed.data };
    }
  } catch {
    // Không hiển thị chi tiết kết nối.
  }
  return { error: 'Chưa tải được buổi chạy. Hãy thử lại.' };
}

/** Lịch sử chạy (T67): một trang, mới nhất trước. */
export async function fetchActivityHistory(
  before?: string,
  signal?: AbortSignal,
): Promise<{ data: ActivityHistory } | { error: string }> {
  try {
    const query = before ? `?before=${encodeURIComponent(before)}` : '';
    const response = await fetch(`/api/activities${query}`, { credentials: 'same-origin', signal });
    if (response.status === 401) return { error: 'Phiên đã hết hạn. Hãy đăng nhập lại.' };
    if (response.ok) {
      const parsed = ActivityHistorySchema.safeParse(await response.json());
      if (parsed.success) return { data: parsed.data };
    }
  } catch {
    // Không hiển thị chi tiết kết nối.
  }
  return { error: 'Chưa tải được lịch sử chạy. Hãy thử lại.' };
}

/** Xoá đường chạy của một buổi (T67). Lỗi thì throw để hộp xác nhận báo lỗi. */
export async function deleteActivityRoute(activityId: string): Promise<void> {
  const response = await fetch(`/api/activities/${encodeURIComponent(activityId)}/route`, {
    method: 'DELETE',
    credentials: 'same-origin',
  });
  if (response.status !== 204) throw new Error('delete_route_failed');
}
