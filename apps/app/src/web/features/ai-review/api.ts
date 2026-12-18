import { AiReviewSchema, type AiReview } from '@run-planner/contracts';

type Outcome = { data: AiReview; error?: undefined } | { data?: undefined; error: string };

const messages: Record<number, string> = {
  401: 'Phiên đã hết hạn. Hãy đăng nhập lại.',
  404: 'Không tìm thấy buổi chạy.',
  409: 'Máy chủ chưa cấu hình AI.',
  429: 'Đã đủ số lượt nhận xét AI. Thử lại sau.',
  502: 'AI chưa trả lời được. Thử lại sau.',
};

async function request(activityId: string, init: RequestInit): Promise<Outcome> {
  try {
    const response = await fetch(`/api/activities/${encodeURIComponent(activityId)}/review`, {
      ...init,
      credentials: 'same-origin',
    });
    if (response.ok) {
      const parsed = AiReviewSchema.safeParse(await response.json());
      if (parsed.success) return { data: parsed.data };
    }
    return { error: messages[response.status] ?? 'Chưa thực hiện được yêu cầu. Hãy thử lại.' };
  } catch {
    return { error: 'Chưa thực hiện được yêu cầu. Hãy thử lại.' };
  }
}

export const aiReviewApi = {
  read: (activityId: string, signal?: AbortSignal) => request(activityId, { signal }),
  generate: (activityId: string) => request(activityId, { method: 'POST' }),
};
