import {
  ProposalsSchema,
  ReadinessProposalCreatedSchema,
  type Proposals,
} from '@run-planner/contracts';

export const PROPOSALS_PATH = '/proposals';
/** Phát khi danh sách đổi, để badge trên tab cập nhật. */
export const PROPOSALS_EVENT = 'run-planner:proposals-changed';

/** Badge trên icon app = số đề xuất chờ duyệt (T30), khi trình duyệt hỗ trợ. */
function updateAppBadge(count: number) {
  const nav = navigator as Navigator & {
    setAppBadge?: (count: number) => Promise<void>;
    clearAppBadge?: () => Promise<void>;
  };
  const done = count > 0 ? nav.setAppBadge?.(count) : nav.clearAppBadge?.();
  void done?.catch(() => {});
}

type Outcome = { data: Proposals; error?: undefined } | { data?: undefined; error: string };

async function request(path: string, init: RequestInit = {}): Promise<Outcome> {
  try {
    const response = await fetch(path, { ...init, credentials: 'same-origin' });
    if (response.ok) {
      const parsed = ProposalsSchema.safeParse(await response.json());
      if (parsed.success) {
        updateAppBadge(parsed.data.pending.length);
        return { data: parsed.data };
      }
    } else {
      const body = (await response.json().catch(() => null)) as {
        error?: { message?: unknown };
      } | null;
      const message = body?.error?.message;
      if (response.status === 409 && typeof message === 'string') return { error: message };
      if (response.status === 401) return { error: 'Phiên đã hết hạn. Hãy đăng nhập lại.' };
    }
  } catch {
    // Không hiển thị chi tiết kết nối.
  }
  return { error: 'Chưa thực hiện được yêu cầu. Hãy thử lại.' };
}

export const proposalsApi = {
  list: (signal?: AbortSignal) => request('/api/proposals', { signal }),
  decide: (id: string, action: 'approve' | 'reject') =>
    request(`/api/proposals/${encodeURIComponent(id)}/${action}`, { method: 'POST' }),
};

/**
 * Tạo đề xuất đổi bài nặng khi HRV 7 ngày thấp (T65). Máy chủ tính lại mức sẵn sàng. Đã có đề
 * xuất cùng loại đang chờ thì không tạo thêm; cả hai trường hợp đều mở hộp thư.
 */
export async function proposeFromReadiness(): Promise<{ ok: true } | { error: string }> {
  try {
    const response = await fetch('/api/proposals/readiness', {
      method: 'POST',
      credentials: 'same-origin',
    });
    if (response.ok) {
      if (ReadinessProposalCreatedSchema.safeParse(await response.json()).success) {
        window.dispatchEvent(new Event(PROPOSALS_EVENT));
        return { ok: true };
      }
    } else {
      const body = (await response.json().catch(() => null)) as {
        error?: { message?: unknown };
      } | null;
      const message = body?.error?.message;
      if (response.status === 409 && typeof message === 'string') return { error: message };
      if (response.status === 401) return { error: 'Phiên đã hết hạn. Hãy đăng nhập lại.' };
    }
  } catch {
    // Không hiển thị chi tiết kết nối.
  }
  return { error: 'Chưa tạo được đề xuất. Hãy thử lại.' };
}
