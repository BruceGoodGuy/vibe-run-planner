import { describe, expect, it } from 'vitest';
import { formatWorkoutAmount, formatWorkoutMinutes } from './format';

const workout = (method: string) => ({
  distanceM: 4080,
  durationS: 45 * 60,
  segments: [{ target: { method } }],
});

describe('formatWorkoutAmount (T75)', () => {
  it('bài có pace: km và thời gian dự kiến', () => {
    expect(formatWorkoutAmount(workout('pace'))).toBe('4,08 km · 45:00');
    expect(formatWorkoutMinutes(workout('pace'))).toBe('45:00');
  });

  it('bài chưa có pace: cả hai là giới hạn dừng', () => {
    expect(formatWorkoutAmount(workout('rpe'))).toBe('Tối đa 45 phút hoặc 4,08 km');
    expect(formatWorkoutMinutes(workout('hr'))).toBe('45 phút');
  });
});
