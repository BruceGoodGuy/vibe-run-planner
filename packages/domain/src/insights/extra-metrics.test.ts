import type { LocalDate } from '@run-planner/contracts';
import { describe, expect, it } from 'vitest';
import { loadHeatmap, vo2maxTrend } from './extra-metrics';

// 2026-12-17 là thứ Năm; tuần này bắt đầu thứ Hai 2026-12-14.
const today = '2026-12-17' as LocalDate;
const d = (value: string) => value as LocalDate;

describe('vo2maxTrend (T64)', () => {
  it('lấy số cuối mỗi tuần trong 6 tuần, bỏ số ngoài khung và số không hợp lệ', () => {
    const result = vo2maxTrend(
      [
        { localDate: d('2026-11-01'), vo2max: 60 }, // trước khung 6 tuần
        { localDate: d('2026-11-09'), vo2max: 50 },
        { localDate: d('2026-11-12'), vo2max: 50.44 },
        { localDate: d('2026-12-01'), vo2max: null },
        { localDate: d('2026-12-15'), vo2max: 52 },
        { localDate: d('2026-12-18'), vo2max: 70 }, // sau hôm nay
      ],
      today,
    );
    expect(result.weeks.map(({ weekStart }) => weekStart)).toEqual([
      '2026-11-09',
      '2026-11-16',
      '2026-11-23',
      '2026-11-30',
      '2026-12-07',
      '2026-12-14',
    ]);
    expect(result.weeks.map(({ value }) => value)).toEqual([50.4, null, null, null, null, 52]);
    expect(result.latest).toEqual({ date: '2026-12-15', value: 52 });
  });

  it('không có số đo thì latest là null', () => {
    expect(vo2maxTrend([{ localDate: today }], today).latest).toBeNull();
  });
});

describe('loadHeatmap (T64)', () => {
  it('cộng tải session-RPE theo ngày, đếm buổi thiếu RPE, tìm tuần khó nhất', () => {
    const result = loadHeatmap(
      [
        { localDate: d('2026-11-15'), sessionLoad: 999 }, // trước khung 5 tuần
        { localDate: d('2026-11-16'), sessionLoad: 150 },
        { localDate: d('2026-12-08'), sessionLoad: 300 },
        { localDate: d('2026-12-08'), sessionLoad: 120.4 },
        { localDate: d('2026-12-09'), sessionLoad: null },
        { localDate: d('2026-12-15'), sessionLoad: 200 },
        { localDate: d('2026-12-18'), sessionLoad: 500 }, // sau hôm nay
      ],
      today,
    );
    expect(result.weeks).toHaveLength(5);
    expect(result.weeks[0]?.weekStart).toBe('2026-11-16');
    expect(result.weeks[0]?.days[0]).toEqual({
      date: '2026-11-16',
      load: 150,
      runs: 1,
      missingRpe: 0,
    });
    const week4 = result.weeks[3]!;
    expect(week4.days[1]).toEqual({ date: '2026-12-08', load: 420, runs: 2, missingRpe: 0 });
    expect(week4.days[2]).toEqual({ date: '2026-12-09', load: 0, runs: 1, missingRpe: 1 });
    expect(week4.total).toBe(420);
    expect(result.weeks[4]?.days[4]).toEqual({
      date: '2026-12-18',
      load: null,
      runs: 0,
      missingRpe: 0,
    });
    expect(result.maxDayLoad).toBe(420);
    expect(result.hardestWeekStart).toBe('2026-12-07');
  });

  it('chưa có buổi nào thì không có tuần khó nhất', () => {
    const result = loadHeatmap([], today);
    expect(result.maxDayLoad).toBe(0);
    expect(result.hardestWeekStart).toBeNull();
  });

  it('hôm nay là Chủ nhật: tuần cuối vẫn bắt đầu thứ Hai trước đó', () => {
    const sunday = '2026-12-20' as LocalDate;
    const result = loadHeatmap([{ localDate: sunday, sessionLoad: 100 }], sunday);
    expect(result.weeks.at(-1)?.weekStart).toBe('2026-12-14');
    expect(result.weeks.at(-1)?.days.at(-1)).toEqual({
      date: sunday,
      load: 100,
      runs: 1,
      missingRpe: 0,
    });
    expect(vo2maxTrend([], sunday).weeks.at(-1)?.weekStart).toBe('2026-12-14');
  });
});
