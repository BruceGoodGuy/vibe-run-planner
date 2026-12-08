import { describe, expect, it } from 'vitest';
import { fakeEnv } from '../testing/fake-env';
import { parseEnv } from './env';

describe('parseEnv', () => {
  it('nhận ENV hợp lệ và đủ binding rate limit', () => {
    for (const mode of ['production', 'development', 'test'] as const) {
      const result = parseEnv(fakeEnv({ ENV: mode }));
      expect(result.ok && result.value.mode).toBe(mode);
    }
  });

  it('thiếu hoặc sai ENV thì lỗi, không ngầm coi là test', () => {
    for (const ENV of [undefined, '', 'TEST', 'staging']) {
      const result = parseEnv(fakeEnv({ ENV }));
      expect(result).toEqual({ ok: false, error: ['ENV'] });
    }
  });

  it('thiếu binding rate limit thì lỗi, chỉ báo tên trường', () => {
    const result = parseEnv(fakeEnv({ RATE_LIMIT_API: undefined, RATE_LIMIT_AUTH: {} }));
    expect(result).toEqual({ ok: false, error: ['RATE_LIMIT_API', 'RATE_LIMIT_AUTH'] });
  });

  it('thiếu binding D1 thì lỗi', () => {
    expect(parseEnv(fakeEnv({ DB: undefined }))).toEqual({ ok: false, error: ['DB'] });
    expect(parseEnv(fakeEnv({ DB: {} }))).toEqual({ ok: false, error: ['DB'] });
  });

  it('báo lỗi không kèm giá trị biến', () => {
    const result = parseEnv(fakeEnv({ ENV: 'bi-mat-123' }));
    expect(JSON.stringify(result)).not.toContain('bi-mat-123');
  });

  it('SETUP_TOKEN tuỳ chọn: trống là tắt, ngắn hơn 32 ký tự thì lỗi', () => {
    const base = fakeEnv();
    expect(parseEnv(base)).toMatchObject({ ok: true, value: { setupToken: undefined } });
    expect(parseEnv({ ...base, SETUP_TOKEN: '' })).toMatchObject({
      ok: true,
      value: { setupToken: undefined },
    });
    const token = 'a'.repeat(32);
    expect(parseEnv({ ...base, SETUP_TOKEN: token })).toMatchObject({
      ok: true,
      value: { setupToken: token },
    });
    expect(parseEnv({ ...base, SETUP_TOKEN: 'ngan' })).toEqual({
      ok: false,
      error: ['SETUP_TOKEN'],
    });
  });
});
