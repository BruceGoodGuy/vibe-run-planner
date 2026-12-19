import { describe, expect, it } from 'vitest';
import { readinessAdvice, type TodayLoad } from './readiness-advice';

const none = { level: null, hrv: null, restingHr: null, sleep: null } as const;

describe('lời khuyên theo mức sẵn sàng (spec §5, T77)', () => {
  it.each([
    ['high', 'hard', 'train_as_planned'],
    ['high', 'easy', 'keep_easy_easy'],
    ['high', 'none', 'free_to_train'],
    ['moderate', 'hard', 'train_with_care'],
    ['moderate', 'easy', 'train_easy'],
    ['moderate', 'none', 'train_easy'],
    ['low', 'hard', 'swap_hard_for_easy'],
    ['low', 'easy', 'easy_or_rest'],
    ['low', 'none', 'easy_or_rest'],
  ] as const)('mức %s, bài %s: %s', (level, today, action) => {
    expect(readinessAdvice({ ...none, level }, today).action).toBe(action);
  });

  it.each<TodayLoad>(['hard', 'easy', 'none'])('chưa đủ dữ liệu, bài %s: nghe cơ thể', (today) => {
    expect(readinessAdvice(none, today)).toEqual({ action: 'listen_to_body', impacts: [] });
  });

  it('chỉ giải thích tín hiệu đang vượt ngưỡng, theo thứ tự HRV, tim nghỉ, giấc ngủ', () => {
    expect(
      readinessAdvice(
        {
          level: 'low',
          hrv: { status: 'low' },
          restingHr: { flagged: true },
          sleep: { flagged: true },
        },
        'hard',
      ).impacts,
    ).toEqual(['hrv_low', 'resting_hr_high', 'sleep_short']);
    expect(
      readinessAdvice(
        {
          level: 'moderate',
          hrv: { status: 'high' },
          restingHr: { flagged: false },
          sleep: { flagged: true },
        },
        'easy',
      ).impacts,
    ).toEqual(['sleep_short']);
  });
});
