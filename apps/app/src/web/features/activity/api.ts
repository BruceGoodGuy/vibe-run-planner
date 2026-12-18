import { ActivityReviewSchema, type ActivityReview } from '@run-planner/contracts';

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
