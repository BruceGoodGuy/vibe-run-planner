import type { ReadinessLevel } from './readiness';

/** Bài hôm nay theo plan đang áp dụng: bài nặng, bài nhẹ, hoặc không có bài (nghỉ, chưa có plan). */
export type TodayLoad = 'hard' | 'easy' | 'none';

/**
 * Lời khuyên theo mức sẵn sàng (spec §5 "Lời khuyên theo mức", T77, Quy tắc app). Chỉ là chữ do code
 * chọn, không tự đổi plan; đổi bài vẫn đi qua đề xuất.
 */
export type ReadinessAction =
  /** Cao, bài nặng: tập đúng bài trong plan. */
  | 'train_as_planned'
  /** Cao, bài nhẹ: chạy nhẹ đúng cường độ. */
  | 'keep_easy_easy'
  /** Cao, không có bài: tập được như dự định. */
  | 'free_to_train'
  /** Vừa, bài nặng: tập được, khởi động kỹ, giảm nếu thấy nặng. */
  | 'train_with_care'
  /** Vừa, bài nhẹ hoặc không có bài: tập được, giữ nhẹ. */
  | 'train_easy'
  /** Thấp, bài nặng: ưu tiên hồi phục, đổi bài nặng thành chạy nhẹ hoặc nghỉ. */
  | 'swap_hard_for_easy'
  /** Thấp, bài nhẹ hoặc không có bài: chạy nhẹ ngắn hoặc nghỉ. */
  | 'easy_or_rest'
  /** Chưa đủ dữ liệu: tập theo plan và nghe cơ thể. */
  | 'listen_to_body';

/** Tín hiệu đang vượt ngưỡng, để giải thích ảnh hưởng tới người chạy. */
export type ReadinessImpact = 'hrv_low' | 'resting_hr_high' | 'sleep_short';

const ACTIONS: Record<ReadinessLevel, Record<TodayLoad, ReadinessAction>> = {
  high: { hard: 'train_as_planned', easy: 'keep_easy_easy', none: 'free_to_train' },
  moderate: { hard: 'train_with_care', easy: 'train_easy', none: 'train_easy' },
  low: { hard: 'swap_hard_for_easy', easy: 'easy_or_rest', none: 'easy_or_rest' },
};

export function readinessAdvice(
  readiness: {
    readonly level: ReadinessLevel | null;
    readonly hrv: { readonly status: 'low' | 'normal' | 'high' } | null;
    readonly restingHr: { readonly flagged: boolean } | null;
    readonly sleep: { readonly flagged: boolean } | null;
  },
  today: TodayLoad,
): { action: ReadinessAction; impacts: ReadinessImpact[] } {
  const impacts: ReadinessImpact[] = [];
  if (readiness.hrv?.status === 'low') impacts.push('hrv_low');
  if (readiness.restingHr?.flagged) impacts.push('resting_hr_high');
  if (readiness.sleep?.flagged) impacts.push('sleep_short');
  const action = readiness.level ? ACTIONS[readiness.level][today] : 'listen_to_body';
  return { action, impacts };
}
