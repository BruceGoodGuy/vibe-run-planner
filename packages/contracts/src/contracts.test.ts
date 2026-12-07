import { describe, expect, it } from 'vitest';
import {
  ApiErrorSchema,
  HealthResponseSchema,
  LocalDateSchema,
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
