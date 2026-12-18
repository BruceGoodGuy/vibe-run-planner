import type { LocalDate } from '@run-planner/contracts';
import { describe, expect, it } from 'vitest';
import { addDays } from '../local-date';
import { marathonModel1TimeS } from '../goal/marathon';
import { riegelTimeS } from '../goal/riegel';
import {
  healthTrends,
  loadTrend,
  planReview,
  racePredictions,
  type HealthDay,
  type ReviewRun,
  type ReviewWorkout,
} from './insights';

const today = '2026-12-17' as LocalDate;
const day = (offset: number) => addDays(today, -offset);
const health = (offset: number, values: Partial<HealthDay> = {}): HealthDay => ({
  localDate: day(offset),
  restingHr: null,
  hrvMs: null,
  sleepDurationS: null,
  ...values,
});

describe('healthTrends', () => {
  it('tính trung bình 7 và 28 ngày khi đủ số ngày đo', () => {
    // Ngày 1..28 trước hôm nay; số đo hôm nay không tính (spec §5).
    const days = Array.from({ length: 28 }, (_, index) =>
      health(index + 1, {
        restingHr: index < 7 ? 50 : 54,
        hrvMs: index < 7 ? 61 : 58,
        sleepDurationS: 7 * 3600 + 20,
      }),
    );
    const trends = healthTrends(days, today);
    expect(trends.restingHr.last7).toEqual({ mean: 50, days: 7 });
    expect(trends.restingHr.last28).toEqual({ mean: 53, days: 28 });
    expect(trends.hrvMs.last7).toEqual({ mean: 61, days: 7 });
    expect(trends.hrvMs.last28).toEqual({ mean: 59, days: 28 });
    // Giấc ngủ làm tròn tới phút.
    expect(trends.sleepDurationS.last7).toEqual({ mean: 7 * 3600, days: 7 });
  });

  it('thiếu ngày đo thì trả null, không đoán', () => {
    const days = [1, 2, 3].map((offset) => health(offset, { restingHr: 50 }));
    const trends = healthTrends(days, today);
    expect(trends.restingHr.last7).toBeNull();
    expect(trends.restingHr.last28).toBeNull();
    expect(trends.hrvMs.last7).toBeNull();
  });

  it('bỏ hôm nay, ngày tương lai, ngày ngoài cửa sổ và số đo không hợp lệ', () => {
    const days = [
      health(-1, { restingHr: 99 }),
      health(0, { restingHr: 99 }),
      health(29, { restingHr: 99 }),
      health(5, { restingHr: 0 }),
      ...[1, 2, 3, 4].map((offset) => health(offset, { restingHr: 48 })),
    ];
    expect(healthTrends(days, today).restingHr.last7).toEqual({ mean: 48, days: 4 });
  });
});

describe('loadTrend', () => {
  it('chia km 7 ngày cho trung bình tuần của 28 ngày', () => {
    const runs = [
      { localDate: day(0), distanceM: 10_000 },
      { localDate: day(6), distanceM: 10_000 },
      { localDate: day(7), distanceM: 20_000 },
      { localDate: day(27), distanceM: 20_000 },
      { localDate: day(28), distanceM: 50_000 },
      { localDate: day(-1), distanceM: 50_000 },
    ];
    // 7 ngày: 20 km. 28 ngày: 60 km → 15 km/tuần. Tỉ lệ 20 / 15 = 1,33.
    expect(loadTrend(runs, today)).toEqual({ last7Km: 20, weeklyAvg28Km: 15, ratio: 1.33 });
  });

  it('không chạy trong 28 ngày thì tỉ lệ là null', () => {
    expect(loadTrend([], today)).toEqual({ last7Km: 0, weeklyAvg28Km: 0, ratio: null });
  });
});

describe('racePredictions', () => {
  it('Riegel tới HM, Model 1 cho marathon, làm tròn lên tới giây', () => {
    const predictions = racePredictions({ distanceM: 5000, timeS: 1500 }, 40);
    expect(predictions).toEqual([
      { distanceM: 5000, status: 'predicted', timeS: 1500, method: 'benchmark' },
      {
        distanceM: 10000,
        status: 'predicted',
        timeS: Math.ceil(riegelTimeS(5000, 1500, 10000)),
        method: 'riegel',
      },
      {
        distanceM: 21097.5,
        status: 'predicted',
        timeS: Math.ceil(riegelTimeS(5000, 1500, 21097.5)),
        method: 'riegel',
      },
      {
        distanceM: 42195,
        status: 'predicted',
        timeS: Math.ceil(marathonModel1TimeS(5000, 1500, 40)),
        method: 'marathon_model_1',
      },
    ]);
    // Neo số: 25:00 ở 5K ra 52:30 ở 10K (1500 × 2^1,07 ≈ 3149,2 s).
    expect(predictions[1]).toMatchObject({ timeS: 3150 });
    // Neo marathon tính tay: v_Riegel = 42195 / (1500 × 8,439^1,07) ≈ 2,8707 m/s; 40 km ≈ 24,855
    // dặm/tuần; v = 0,16019 + 0,83076 × 2,8707 + 0,06424 × 2,4855 ≈ 2,7047 m/s → ≈ 15.600 s.
    const marathon = predictions[3];
    expect(marathon?.status === 'predicted' && Math.abs(marathon.timeS - 15_600) < 10).toBe(true);
  });

  it('thiếu km tuần hoặc mốc 3K thì không dự đoán marathon', () => {
    expect(racePredictions({ distanceM: 10000, timeS: 3000 }, undefined)[3]).toEqual({
      distanceM: 42195,
      status: 'unavailable',
      reason: 'MISSING_WEEKLY_KM',
    });
    expect(racePredictions({ distanceM: 3000, timeS: 840 }, 40)[3]).toEqual({
      distanceM: 42195,
      status: 'unavailable',
      reason: 'MARATHON_BENCHMARK_DISTANCE',
    });
  });

  it('mốc không phải cự ly chuẩn thì không dự đoán', () => {
    expect(racePredictions({ distanceM: 7000, timeS: 2100 }, 40)).toEqual([]);
  });
});

describe('planReview', () => {
  const start = day(10);
  const workouts: ReviewWorkout[] = [
    { id: 'w1', date: day(9), purpose: 'aerobic_endurance', distanceM: 8000 },
    { id: 'w2', date: day(7), purpose: 'lactate_threshold', distanceM: 10000 },
    { id: 'w3', date: day(5), purpose: 'lactate_threshold', distanceM: 10000 },
    { id: 'w4', date: day(2), purpose: 'aerobic_endurance', distanceM: 8000 },
    { id: 'w5', date: day(-2), purpose: 'long_endurance', distanceM: 20000 },
  ];
  const runs: ReviewRun[] = [
    { localDate: day(9), distanceM: 8200, matched: { workoutId: 'w1', statuses: ['pass'] } },
    {
      localDate: day(7),
      distanceM: 10100,
      matched: { workoutId: 'w2', statuses: ['pass', 'flag'] },
    },
    {
      localDate: day(5),
      distanceM: 9000,
      matched: { workoutId: 'w3', statuses: ['fail', 'flag'] },
    },
    // Chạy thêm ngoài plan: cộng km, không ghép bài.
    { localDate: day(3), distanceM: 5000, matched: null },
    // Trước ngày bắt đầu plan: bỏ.
    { localDate: day(12), distanceM: 9000, matched: null },
  ];

  it('đếm theo loại bài và trạng thái tiêu chí, không có điểm tổng', () => {
    const review = planReview(start, workouts, runs, today);
    expect(review).toEqual({
      from: start,
      through: today,
      plannedWorkouts: 4,
      matchedWorkouts: 3,
      plannedKm: 36,
      actualKm: 32.3,
      byPurpose: [
        {
          purpose: 'aerobic_endurance',
          planned: 2,
          matched: 1,
          allPass: 1,
          flagged: 0,
          failed: 0,
          insufficient: 0,
        },
        {
          purpose: 'lactate_threshold',
          planned: 2,
          matched: 2,
          allPass: 0,
          flagged: 1,
          failed: 1,
          insufficient: 0,
        },
      ],
    });
  });

  it('một bài chỉ tính một lần và bài thiếu dữ liệu vào nhóm riêng', () => {
    const review = planReview(
      start,
      workouts,
      [
        {
          localDate: day(9),
          distanceM: 8000,
          matched: { workoutId: 'w1', statuses: ['pass', 'insufficient_data'] },
        },
        { localDate: day(9), distanceM: 2000, matched: { workoutId: 'w1', statuses: ['pass'] } },
        // Bài tương lai không tính.
        { localDate: day(0), distanceM: 4000, matched: { workoutId: 'w5', statuses: ['pass'] } },
      ],
      today,
    );
    expect(review.matchedWorkouts).toBe(1);
    expect(review.byPurpose[0]).toMatchObject({ matched: 1, insufficient: 1, allPass: 0 });
  });
});
