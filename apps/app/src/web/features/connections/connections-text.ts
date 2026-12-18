import type {
  SyncErrorCode,
  SyncStatus,
  WorkoutPushError,
  WorkoutPushOverview,
} from '@run-planner/contracts';

const time = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh',
  hour: '2-digit',
  minute: '2-digit',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});

const errors: Record<WorkoutPushError, string> = {
  unauthorized: 'intervals.icu từ chối API key.',
  rate_limited: 'intervals.icu đang giới hạn số lần gửi.',
  network: 'Không nhận được phản hồi từ intervals.icu.',
  rejected: 'intervals.icu không nhận nội dung một số bài.',
  invalid_response: 'Phản hồi của intervals.icu không như mong đợi.',
  invalid_workout: 'App không đọc được cấu trúc một số bài đã lưu.',
};

export interface ConnectionText {
  readonly tone: 'good' | 'neutral' | 'err';
  readonly status: string;
  readonly detail?: string;
  readonly retry: boolean;
}

/** Tóm tắt việc gửi bài lên intervals.icu của plan đang áp dụng (T18). Không chứa key. */
export function pushSummary(overview: WorkoutPushOverview): ConnectionText {
  if (!overview.connected)
    return {
      tone: 'neutral',
      status: 'Chưa kết nối',
      detail: 'Máy chủ chưa có API key của intervals.icu nên app chưa gửi bài lên đồng hồ.',
      retry: false,
    };
  const failed = overview.items.filter(({ status }) => status === 'error');
  if (failed.length) {
    const reason = failed.map(({ error }) => error).find((error) => error !== null);
    return {
      tone: 'err',
      status: `${failed.length} bài chưa gửi được`,
      detail: reason ? errors[reason] : undefined,
      retry: true,
    };
  }
  const sent = overview.items.filter(({ status }) => status === 'sent');
  const last = sent
    .map(({ at }) => at)
    .filter((at): at is string => at !== null)
    .sort()
    .at(-1);
  const waiting = overview.items.length - sent.length;
  return {
    tone: 'good',
    status: 'Đã kết nối',
    detail: [
      `${sent.length} bài đã gửi`,
      ...(waiting ? [`${waiting} bài chờ gửi`] : []),
      ...(last ? [`lần gửi cuối ${time.format(new Date(last))}`] : []),
    ].join(' · '),
    retry: false,
  };
}

const pullErrors: Record<SyncErrorCode, string> = {
  unauthorized: 'intervals.icu từ chối API key.',
  rate_limited: 'intervals.icu đang giới hạn số lần đọc.',
  network: 'Không nhận được phản hồi từ intervals.icu.',
  invalid_response: 'Phản hồi của intervals.icu không như mong đợi.',
  fit_too_large: 'File FIT quá lớn.',
  pagination_limit: 'Quá nhiều dữ liệu trong một lượt.',
  internal: 'Lỗi khi lưu dữ liệu.',
  not_configured: 'Máy chủ chưa cấu hình intervals.icu.',
};

/** Lần đồng bộ buổi chạy và chỉ số sức khoẻ cuối cùng, kèm lỗi của lượt gần nhất (T62). */
export function pullSummary(status: SyncStatus): ConnectionText {
  const last = status.lastSyncedAt
    ? `Lần cuối thành công ${time.format(new Date(status.lastSyncedAt))}`
    : 'Chưa đồng bộ thành công lần nào';
  if (status.lastError)
    return {
      tone: 'err',
      status: 'Lỗi đồng bộ',
      detail: `${pullErrors[status.lastError.code]} Lúc ${time.format(new Date(status.lastError.failedAt))}. ${last}.`,
      retry: true,
    };
  if (!status.lastSyncedAt) return { tone: 'neutral', status: 'Chưa đồng bộ', retry: true };
  return {
    tone: 'good',
    status: 'Đã đồng bộ',
    detail: `Lần cuối ${time.format(new Date(status.lastSyncedAt))}`,
    retry: true,
  };
}
