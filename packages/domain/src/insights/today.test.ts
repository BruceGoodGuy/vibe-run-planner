import type { LocalDate } from '@run-planner/contracts';
import { describe, expect, it } from 'vitest';
import { addDays } from '../local-date';
import type { HealthDay } from './insights';
import { todayOverview, type TodayWorkout } from './today';

// Thứ Năm 17/12/2026: tuần lịch từ thứ Hai 14/12 tới Chủ nhật 20/12.
const today = '2026-12-17' as LocalDate;
const day = (offset: number) => addDays(today, offset);
const workout = (
  offset: number,
  distanceM: number,
  purpose = 'aerobic_endurance',
): TodayWorkout => ({
  date: day(offset),
  purpose,
  distanceM,
  durationS: 3000,
  hard: purpose !== 'aerobic_endurance',
});
const health = (offset: number, values: Partial<HealthDay>): HealthDay => ({
  localDate: day(offset),
  restingHr: null,
  hrvMs: null,
  sleepDurationS: null,
  ...values,
});

describe('todayOverview', () => {
  const plan = {
    weeks: [
      { startDate: day(-10), endDate: day(-4) },
      { startDate: day(-3), endDate: day(3) },
    ],
    workouts: [
      workout(-2, 8000),
      workout(0, 10_000, 'lactate_threshold'),
      workout(2, 6000),
      workout(3, 16_000, 'long_endurance'),
    ],
  };

  it('lấy bài hôm nay, tuần của plan và km tuần lịch', () => {
    const overview = todayOverview(
      today,
      plan,
      [
        { localDate: day(-2), distanceM: 8400 },
        { localDate: day(-1), distanceM: 3000 },
        { localDate: day(-5), distanceM: 9000 },
        // Ngày mai chưa tính.
        { localDate: day(1), distanceM: 5000 },
      ],
      [],
    );
    expect(overview.planWeek).toEqual({ number: 2, total: 2 });
    expect(overview.workout).toMatchObject({ purpose: 'lactate_threshold', distanceM: 10_000 });
    expect(overview.week.days.map(({ date }) => date)).toEqual(
      [-3, -2, -1, 0, 1, 2, 3].map((offset) => day(offset)),
    );
    expect(overview.week.days[1]).toEqual({ date: day(-2), plannedKm: 8, actualKm: 8.4 });
    expect(overview.week.days[4]).toEqual({ date: day(1), plannedKm: 0, actualKm: 0 });
    expect(overview.week).toMatchObject({
      plannedKm: 40,
      actualKm: 11.4,
      plannedSessions: 4,
      doneSessions: 1,
    });
  });

  it('không có plan thì không có bài và không có tuần plan', () => {
    const overview = todayOverview(today, null, [], []);
    expect(overview.planWeek).toBeNull();
    expect(overview.workout).toBeNull();
    expect(overview.week).toMatchObject({ plannedKm: 0, plannedSessions: 0 });
  });

  it('so số đo hôm nay với trung bình 7 ngày trước, thiếu ngày thì không so', () => {
    const days = [
      health(0, { hrvMs: 41, restingHr: 54, sleepDurationS: 5 * 3600 + 10 * 60 }),
      ...[1, 2, 3, 4].map((offset) => health(-offset, { hrvMs: 52, restingHr: 48 })),
      // Ngoài 7 ngày: bỏ.
      health(-8, { hrvMs: 99 }),
    ];
    const { signals } = todayOverview(today, null, [], days);
    const series = (last: number | null, prior: number | null) => [
      ...Array.from({ length: 9 }, () => null),
      ...Array.from({ length: 4 }, () => prior),
      last,
    ];
    expect(signals.hrvMs).toEqual({
      last: 41,
      avg7: { mean: 52, days: 4 },
      // Ngày -8 nằm ngoài TB 7 ngày nhưng vẫn trong đường 14 ngày.
      series: series(41, 52).map((value, index) => (index === 5 ? 99 : value)),
    });
    expect(signals.restingHr).toEqual({
      last: 54,
      avg7: { mean: 48, days: 4 },
      series: series(54, 48),
    });
    expect(signals.sleepDurationS).toEqual({
      last: 18_600,
      avg7: null,
      series: series(18_600, null),
    });
  });

  it('đường xu hướng 14 ngày, cũ trước, gồm cả ngày ngoài cửa sổ 7 ngày (T66)', () => {
    const days = [health(0, { hrvMs: 41 }), health(-1, { hrvMs: 52 }), health(-8, { hrvMs: 99 })];
    const { series } = todayOverview(today, null, [], days).signals.hrvMs;
    expect(series).toHaveLength(14);
    expect(series.at(-1)).toBe(41);
    expect(series.at(-2)).toBe(52);
    expect(series.at(-9)).toBe(99);
    expect(series.filter((value) => value === null)).toHaveLength(11);
  });
});
