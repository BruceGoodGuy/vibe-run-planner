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
  it('mã khôi phục (T07): đủ ba biến mới bật; thiếu một biến thì tắt', () => {
    const recovery = {
      TURNSTILE_SITE_KEY: '0xsite',
      TURNSTILE_SECRET: 'secret', // gitleaks:allow
      IP_HASH_KEY: 'k'.repeat(32),
    };
    expect(parseEnv(fakeEnv(recovery))).toMatchObject({
      ok: true,
      value: { recovery: { turnstileSiteKey: '0xsite', ipHashKey: 'k'.repeat(32) } },
    });
    for (const key of Object.keys(recovery)) {
      expect(parseEnv(fakeEnv({ ...recovery, [key]: '' }))).toMatchObject({
        ok: true,
        value: { recovery: null },
      });
    }
    expect(parseEnv(fakeEnv({ ...recovery, IP_HASH_KEY: 'ngan' }))).toEqual({
      ok: false,
      error: ['IP_HASH_KEY'],
    });
  });

  it('INTERVALS_API_KEY (T18): bỏ khoảng trắng hai đầu; sai định dạng thì coi như chưa có', () => {
    const keyOf = (INTERVALS_API_KEY?: string) => {
      const result = parseEnv(fakeEnv({ INTERVALS_API_KEY }));
      return result.ok ? result.value.intervalsApiKey : 'misconfigured';
    };
    expect(keyOf('  khoa-thu-khong-phai-that\n')).toBe('khoa-thu-khong-phai-that');
    for (const bad of [undefined, '', 'ngan', 'co dau cach o giua']) expect(keyOf(bad)).toBeNull();
  });

  it('email (T07): đủ ba biến mới có Resend; địa chỉ sai định dạng thì lỗi', () => {
    const mail = {
      RESEND_API_KEY: 're_x', // gitleaks:allow
      MAIL_FROM: 'onboarding@resend.dev',
      MAIL_TO: 'penn@example.com',
    };
    expect(parseEnv(fakeEnv(mail))).toMatchObject({
      ok: true,
      value: { mail: { from: 'onboarding@resend.dev', to: 'penn@example.com' } },
    });
    expect(parseEnv(fakeEnv({ ...mail, MAIL_TO: '' }))).toMatchObject({
      ok: true,
      value: { mail: null },
    });
    expect(parseEnv(fakeEnv({ ...mail, MAIL_TO: 'khong-phai-email' }))).toEqual({
      ok: false,
      error: ['MAIL_TO'],
    });
  });

  it('AI: có Gateway thì đi qua Gateway, chưa có thì chỉ gọi thẳng OpenAI (T72)', () => {
    const ai = (vars: Record<string, string | undefined>) => {
      const result = parseEnv(fakeEnv(vars));
      return result.ok ? result.value.ai : 'lỗi';
    };
    expect(ai({ AI_API_KEY: undefined, AI_PROVIDER: 'openai/gpt-4.1-mini' })).toBeNull();
    expect(ai({ AI_API_KEY: 'test-only-key', AI_PROVIDER: 'openai/gpt-4.1-mini' })).toEqual({
      accountId: null,
      gatewayId: null,
      apiKey: 'test-only-key',
      model: 'openai/gpt-4.1-mini',
    });
    // Không có Gateway: model khác OpenAI hoặc chưa đặt model thì coi như chưa cấu hình.
    expect(
      ai({ AI_API_KEY: 'test-only-key', AI_PROVIDER: 'anthropic/claude-sonnet-5-5' }),
    ).toBeNull();
    expect(ai({ AI_API_KEY: 'test-only-key', AI_PROVIDER: undefined })).toBeNull();
    expect(ai({ AI_API_KEY: 'test-only-key', AI_PROVIDER: 'sk-dan-nham-key' })).toBeNull();
    expect(
      ai({
        AI_API_KEY: 'test-only-key',
        AI_GATEWAY_ACCOUNT_ID: '0123456789abcdef0123456789abcdef',
        AI_GATEWAY_ID: 'gw',
        AI_PROVIDER: undefined,
      }),
    ).toMatchObject({
      accountId: '0123456789abcdef0123456789abcdef',
      gatewayId: 'gw',
      model: 'anthropic/claude-sonnet-5-5',
    });
  });
});
