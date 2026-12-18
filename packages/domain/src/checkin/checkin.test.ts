import { LocalDateSchema } from '@run-planner/contracts';
import { describe, expect, it } from 'vitest';
import {
  CHECKIN_RULES,
  detectPainStreak,
  easyReplacement,
  pickHardWorkout,
  shoeWear,
} from './checkin';

const date = (day: string) => LocalDateSchema.parse(day);

describe('detectPainStreak', () => {
  it('hai buổi liền nhau cùng vị trí thì có chuỗi đau', () => {
    expect(
      detectPainStreak(
        [
          { activityId: 'a', pain: ['knee', 'calf'] },
          { activityId: 'b', pain: ['calf', 'knee'] },
        ],
        'b',
      ),
    ).toEqual({ locations: ['calf', 'knee'], activityIds: ['a', 'b'] });
  });

  it('check-in buổi cũ hơn cũng xét với buổi liền sau', () => {
    expect(
      detectPainStreak(
        [
          { activityId: 'a', pain: ['shin'] },
          { activityId: 'b', pain: ['shin'] },
        ],
        'a',
      ),
    ).toEqual({ locations: ['shin'], activityIds: ['a', 'b'] });
  });

  it('khác vị trí, có buổi không đau hoặc chưa check-in xen giữa thì không có chuỗi', () => {
    expect(
      detectPainStreak(
        [
          { activityId: 'a', pain: ['knee'] },
          { activityId: 'b', pain: ['calf'] },
        ],
        'b',
      ),
    ).toBeNull();
    expect(
      detectPainStreak(
        [
          { activityId: 'a', pain: ['knee'] },
          { activityId: 'b', pain: [] },
          { activityId: 'c', pain: ['knee'] },
        ],
        'c',
      ),
    ).toBeNull();
    expect(
      detectPainStreak(
        [
          { activityId: 'a', pain: ['knee'] },
          { activityId: 'b', pain: null },
          { activityId: 'c', pain: ['knee'] },
        ],
        'c',
      ),
    ).toBeNull();
  });

  it('không tìm thấy buổi đích hoặc chỉ có một buổi thì không có chuỗi', () => {
    expect(detectPainStreak([{ activityId: 'a', pain: ['knee'] }], 'a')).toBeNull();
    expect(detectPainStreak([{ activityId: 'a', pain: ['knee'] }], 'x')).toBeNull();
  });
});

describe('shoeWear', () => {
  it('cộng km ban đầu với km đã chạy, dùng mốc mặc định 700 km', () => {
    expect(shoeWear({ initialM: 100_000, runM: 450_000, replaceAtM: null })).toEqual({
      totalM: 550_000,
      replaceAtM: CHECKIN_RULES.shoeReplaceAtM,
      remainingM: 150_000,
      warn: false,
    });
  });

  it('cảnh báo khi còn dưới 100 km, không cảnh báo đúng 100 km', () => {
    expect(shoeWear({ initialM: 0, runM: 600_000, replaceAtM: null }).warn).toBe(false);
    expect(shoeWear({ initialM: 0, runM: 600_001, replaceAtM: null }).warn).toBe(true);
  });

  it('dùng mốc riêng của đôi giày, quá mốc thì km còn lại âm', () => {
    expect(shoeWear({ initialM: 0, runM: 650_000, replaceAtM: 600_000 })).toEqual({
      totalM: 650_000,
      replaceAtM: 600_000,
      remainingM: -50_000,
      warn: true,
    });
  });
});

describe('pickHardWorkout', () => {
  const today = date('2026-12-17');
  const run = (day: string, hard: boolean, purpose = 'training') => ({
    id: day,
    date: date(day),
    hard,
    purpose,
    durationS: 3000,
  });

  it('chọn bài nặng đầu tiên trong 7 ngày tới, không tính hôm nay', () => {
    expect(
      pickHardWorkout(
        [run('2026-12-20', true), run('2026-12-17', false), run('2026-12-18', true)],
        today,
      )?.id,
    ).toBe('2026-12-18');
    expect(pickHardWorkout([run('2026-12-17', true)], today)).toBeNull();
  });

  it('bỏ bài đã qua, ngoài cửa sổ và buổi test', () => {
    expect(
      pickHardWorkout(
        [
          run('2026-12-16', true),
          run('2026-12-25', true),
          run('2026-12-19', true, 'benchmark_test'),
        ],
        today,
      ),
    ).toBeNull();
    expect(pickHardWorkout([run('2026-12-24', true)], today)?.id).toBe('2026-12-24');
  });

  it('cửa sổ HRV (T65): hôm nay và ngày mai', () => {
    const window = { from: 0, to: 1 };
    expect(pickHardWorkout([run('2026-12-17', true)], today, window)?.id).toBe('2026-12-17');
    expect(pickHardWorkout([run('2026-12-19', true)], today, window)).toBeNull();
  });
});

describe('easyReplacement', () => {
  it('chạy nhẹ cùng ngày, thời lượng không dài hơn bài gốc', () => {
    expect(easyReplacement({ date: date('2026-12-18'), durationS: 2400.7 })).toEqual({
      kind: 'easy',
      title: 'Chạy nhẹ thay bài nặng',
      date: '2026-12-18',
      steps: [{ zone: 'E', duration_s: 2400 }],
    });
  });

  it('bài dài trên 90 phút thì chạy nhẹ tối đa 90 phút để không còn là bài nặng', () => {
    expect(easyReplacement({ date: date('2026-12-20'), durationS: 7200 }).steps).toEqual([
      { zone: 'E', duration_s: 5400 },
    ]);
  });
});
