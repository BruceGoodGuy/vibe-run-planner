import { describe, expect, it } from 'vitest';
import {
  ApiErrorSchema,
  isAllowedPushEndpoint,
  GoalInputSchema,
  HealthResponseSchema,
  LocalDateSchema,
  PlanCheckSchema,
  RULE_CODES,
  WorkerVarsSchema,
  err,
  ok,
} from './index';

describe('Result', () => {
  it('ok và err thu hẹp kiểu theo trường ok', () => {
    const results = [ok(1), err('loi')];
    const values = results.map((r) => (r.ok ? r.value : r.error));
    expect(values).toEqual([1, 'loi']);
  });
});

describe('LocalDateSchema', () => {
  it('nhận ngày hợp lệ dạng YYYY-MM-DD', () => {
    expect(LocalDateSchema.safeParse('2026-12-17').success).toBe(true);
    expect(LocalDateSchema.safeParse('2028-02-29').success).toBe(true);
  });

  it('từ chối ngày sai định dạng hoặc không tồn tại', () => {
    for (const s of ['2026-2-1', '17/12/2026', '2026-13-01', '2026-02-30', '2027-02-29', '']) {
      expect(LocalDateSchema.safeParse(s).success, s).toBe(false);
    }
  });
});

describe('HealthResponseSchema', () => {
  it('đúng dạng { ok: true, version }', () => {
    expect(HealthResponseSchema.safeParse({ ok: true, version: '0.1.0' }).success).toBe(true);
    expect(HealthResponseSchema.safeParse({ ok: false, version: '0.1.0' }).success).toBe(false);
    expect(HealthResponseSchema.safeParse({ ok: true, version: '' }).success).toBe(false);
  });
});

describe('ApiErrorSchema', () => {
  it('đúng dạng { error: { code, message } }', () => {
    expect(ApiErrorSchema.safeParse({ error: { code: 'not_found', message: 'x' } }).success).toBe(
      true,
    );
    expect(ApiErrorSchema.safeParse({ error: 'x' }).success).toBe(false);
  });
});

describe('WorkerVarsSchema', () => {
  it('chỉ nhận ENV là production, development hoặc test', () => {
    for (const ENV of ['production', 'development', 'test']) {
      expect(WorkerVarsSchema.safeParse({ ENV }).success, ENV).toBe(true);
    }
    for (const ENV of ['', 'TEST', 'prod', undefined, 1]) {
      expect(WorkerVarsSchema.safeParse({ ENV }).success, String(ENV)).toBe(false);
    }
  });
});

describe('GoalInputSchema', () => {
  const valid = {
    benchmark: { date: '2026-12-12', distanceM: 5000, timeS: 1265, rpe: 9 },
    race: { distanceM: 21097.5, date: '2027-01-10', forecastTemperatureC: 26 },
    mode: 'crazy',
    training4w: { avgWeeklyKm: 38, longestRunKm: 16 },
  };

  it('nhận đầu vào hợp lệ', () => {
    expect(GoalInputSchema.safeParse(valid).success).toBe(true);
  });

  it('từ chối số hỏng mà domain sẽ throw (NaN, Infinity, âm, ngoài miền)', () => {
    const bad = [
      { ...valid, benchmark: { ...valid.benchmark, timeS: Number.NaN } },
      { ...valid, benchmark: { ...valid.benchmark, distanceM: Number.POSITIVE_INFINITY } },
      { ...valid, benchmark: { ...valid.benchmark, rpe: 11 } },
      { ...valid, race: { ...valid.race, forecastTemperatureC: 99 } },
      { ...valid, race: { ...valid.race, distanceM: -1 } },
      { ...valid, mode: 'turbo' },
      { ...valid, training4w: { avgWeeklyKm: -5 } },
      { ...valid, training4w: { longestRunKm: Number.NaN } },
    ];
    for (const b of bad) expect(GoalInputSchema.safeParse(b).success).toBe(false);
  });

  it('từ chối trường lạ (strict)', () => {
    expect(GoalInputSchema.safeParse({ ...valid, extra: 1 }).success).toBe(false);
  });
});

describe('PlanCheckSchema', () => {
  const result = (code: string) => ({
    code,
    status: 'pass',
    severity: 'block',
    evidence: 'app_rule',
    sources: ['app-rule'],
    unit: 'count',
    actual: 2,
    threshold: { min: null, max: 3 },
    violations: [],
  });

  it('nhận đủ 15 kết quả theo thứ tự V01–V15', () => {
    const parsed = PlanCheckSchema.safeParse({
      engineVersion: 7,
      approvable: true,
      results: RULE_CODES.map(result),
    });
    expect(parsed.success).toBe(true);
  });

  it('từ chối thiếu mã, sai thứ tự hay trường lạ', () => {
    const results = RULE_CODES.map(result);
    for (const bad of [
      results.slice(1),
      [results[1], results[0], ...results.slice(2)],
      [{ ...results[0], note: 'x' }, ...results.slice(1)],
    ]) {
      const parsed = PlanCheckSchema.safeParse({
        engineVersion: 7,
        approvable: true,
        results: bad,
      });
      expect(parsed.success).toBe(false);
    }
  });
});

describe('Web Push endpoint (T30)', () => {
  it('chỉ nhận HTTPS tới dịch vụ push đã biết', () => {
    for (const allowed of [
      'https://web.push.apple.com/QGuQ',
      'https://fcm.googleapis.com/fcm/send/abc:def',
      'https://updates.push.services.mozilla.com/wpush/v2/x',
      'https://wns2-par02p.notify.windows.com/w/?token=x',
    ])
      expect(isAllowedPushEndpoint(allowed)).toBe(true);
    for (const blocked of [
      'http://fcm.googleapis.com/fcm/send/x',
      'https://fcm.googleapis.com.evil.test/x',
      'https://user@fcm.googleapis.com/x',
      'https://fcm.googleapis.com:8443/x',
      'https://169.254.169.254/latest',
      'https://evil.test/web.push.apple.com/',
      'https://web.push.apple.com',
    ])
      expect(isAllowedPushEndpoint(blocked)).toBe(false);
  });
});
