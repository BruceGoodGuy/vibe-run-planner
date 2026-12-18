import type { LocalDate } from '@run-planner/contracts';
import { describe, expect, it } from 'vitest';
import { addDays } from '../local-date';
import type { HealthDay } from './insights';
import { readiness } from './readiness';

const today = '2026-12-18' as LocalDate;

/** `value(offset)` trả số đo của ngày hôm nay + offset (offset âm là quá khứ). */
function days(
  from: number,
  to: number,
  value: (offset: number) => Partial<Omit<HealthDay, 'localDate'>>,
): HealthDay[] {
  const out: HealthDay[] = [];
  for (let offset = from; offset <= to; offset++)
    out.push({
      localDate: addDays(today, offset),
      restingHr: null,
      hrvMs: null,
      sleepDurationS: null,
      ...value(offset),
    });
  return out;
}

// Nền HRV dao động 45/55 ms xen kẽ: ln-SD ≈ 0,10, dải 0,5σ hẹp quanh ~49,7 ms.
const baseHrv = (offset: number) => ({ hrvMs: offset % 2 === 0 ? 45 : 55 });

describe('readiness (spec §5, T65)', () => {
  it('chưa đủ dữ liệu ở mọi tín hiệu thì không có mức', () => {
    expect(
      readiness(
        days(-3, 0, () => ({ hrvMs: 50 })),
        today,
      ),
    ).toEqual({
      level: null,
      hrv: null,
      restingHr: null,
      sleep: null,
    });
  });

  it('HRV 7 ngày dưới μ − 0,5σ (ln) là HRV thấp và mức Thấp', () => {
    const health = [...days(-60, -7, baseHrv), ...days(-6, 0, () => ({ hrvMs: 40 }))];
    const result = readiness(health, today);
    expect(result.hrv?.status).toBe('low');
    expect(result.hrv?.mean7Ms).toBe(40);
    expect(result.hrv?.lowMs).toBeGreaterThan(40);
    expect(result.level).toBe('low');
  });

  it('HRV trong dải, không cờ nào: mức Cao', () => {
    const health = days(-60, 0, (o) => ({
      ...baseHrv(o),
      restingHr: 48,
      sleepDurationS: 8 * 3600,
    }));
    const result = readiness(health, today);
    expect(result.hrv?.status).toBe('normal');
    expect(result.restingHr).toEqual({ mean7: 48, baseline: 48, flagged: false });
    expect(result.sleep).toEqual({ mean7S: 8 * 3600, flagged: false });
    expect(result.level).toBe('high');
  });

  it('một cờ (ngủ dưới 7 giờ): mức Vừa; thêm nhịp tim nghỉ tăng ≥ 5 bpm: mức Thấp', () => {
    const sleepy = days(-60, 0, (o) => ({
      ...baseHrv(o),
      restingHr: 48,
      sleepDurationS: o >= -6 ? 6 * 3600 : 8 * 3600,
    }));
    expect(readiness(sleepy, today).level).toBe('moderate');
    const both = days(-60, 0, (o) => ({
      ...baseHrv(o),
      restingHr: o >= -6 ? 56 : 48,
      sleepDurationS: o >= -6 ? 6 * 3600 : 8 * 3600,
    }));
    const result = readiness(both, today);
    expect(result.restingHr?.flagged).toBe(true);
    expect(result.level).toBe('low');
  });

  it('nền HRV dưới 14 đêm (13 đêm) thì không xét HRV; cửa sổ ngắn cần ít nhất 4 đêm', () => {
    expect(readiness([...days(-16, -7, baseHrv), ...days(-3, 0, baseHrv)], today).hrv).toBeNull();
    expect(readiness([...days(-60, -7, baseHrv), ...days(-2, 0, baseHrv)], today).hrv).toBeNull();
  });

  it('nhịp tim nghỉ tăng 4 bpm chưa gắn cờ (ngưỡng 5 bpm)', () => {
    const health = days(-28, 0, (o) => ({ restingHr: o >= -6 ? 52 : 48 }));
    expect(readiness(health, today).restingHr?.flagged).toBe(false);
  });
});
