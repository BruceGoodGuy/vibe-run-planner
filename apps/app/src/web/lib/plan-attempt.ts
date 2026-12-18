export const PLAN_DATA_PATH = '/plans/data';

export function withPlanAttempt(path: string, attemptId?: string) {
  return attemptId ? `${path}?attemptId=${encodeURIComponent(attemptId)}` : path;
}

const ATTEMPT_KEY = 'run-planner:plan-attempt';
/** Một lượt lập plan sống tối đa 24 giờ: quá hạn thì hỏi lại đau và chấn thương (spec §1.1). */
export const PLAN_ATTEMPT_TTL_MS = 24 * 60 * 60 * 1000;

/**
 * Mã lượt lập plan hiện tại (T71). Giữ trong localStorage để câu trả lời đau/chấn thương
 * của lượt này không mất khi app tải lại hoặc đi qua màn khác. Lượt chỉ kết thúc khi plan
 * được lưu, khi đăng xuất, hoặc sau 24 giờ.
 */
export function currentPlanAttempt(now = Date.now()): string {
  try {
    const raw = localStorage.getItem(ATTEMPT_KEY);
    if (raw) {
      const stored = JSON.parse(raw) as { id?: unknown; startedAt?: unknown };
      if (
        typeof stored.id === 'string' &&
        /^[0-9a-f-]{36}$/.test(stored.id) &&
        typeof stored.startedAt === 'number' &&
        stored.startedAt <= now &&
        now - stored.startedAt < PLAN_ATTEMPT_TTL_MS
      ) {
        return stored.id;
      }
    }
    const id = crypto.randomUUID();
    localStorage.setItem(ATTEMPT_KEY, JSON.stringify({ id, startedAt: now }));
    return id;
  } catch {
    // Không có localStorage (chế độ riêng tư): mỗi lần là một lượt mới, như trước T71.
    return crypto.randomUUID();
  }
}

/** Kết thúc lượt: plan đã lưu hoặc đăng xuất. Lượt kế tiếp hỏi lại đau và chấn thương. */
export function endPlanAttempt() {
  try {
    localStorage.removeItem(ATTEMPT_KEY);
  } catch {
    // Không có localStorage thì không có gì để xoá.
  }
}
