import { resetAllUsers } from '@run-planner/db/testing';
import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp, realDeps } from '../../index';
import { ORIGIN, fakeAssets, fakeRateLimit, url } from '../../testing/fake-env';
import { softAuthenticator } from '../../testing/soft-authenticator';

/*
 * Tích hợp luồng mã khôi phục (T07): route → service → D1 local, WebAuthn thật bằng authenticator
 * phần mềm. Turnstile Siteverify và Resend thay bằng `fetcher` giả; đồng hồ giả để kiểm khoá 15 phút.
 */

beforeEach(() => resetAllUsers(env.DB));

const TOKEN = 'thiet-lap-test-0123456789abcdef0123456789'; // gitleaks:allow (giá trị test)
const START = Date.parse('2026-12-08T00:00:00.000Z');
const MIN = 60 * 1000;
const RECOVERY_VARS = {
  TURNSTILE_SITE_KEY: '0x-site-key-test',
  TURNSTILE_SECRET: 'turnstile-secret-test', // gitleaks:allow
  IP_HASH_KEY: 'khoa-bam-ip-test-0123456789abcdef0123456789', // gitleaks:allow
  RESEND_API_KEY: 're_test', // gitleaks:allow
  MAIL_FROM: 'onboarding@resend.dev',
  MAIL_TO: 'penn@example.com',
};

type Siteverify = { success: boolean; hostname?: string; action?: string } | 'error';

function harness(overrides: Record<string, unknown> = {}) {
  let now = START;
  const sent: { to: string[]; text: string; subject: string }[] = [];
  const siteverifyBodies: Record<string, unknown>[] = [];
  const state = {
    siteverify: { success: true, hostname: 'run-planner.test', action: 'recovery' } as Siteverify,
    mailOk: true as boolean | 'throw',
  };
  const reply = (res: Response) => Promise.resolve(res);
  const fetcher: typeof fetch = (input, init) => {
    const target = input instanceof Request ? input.url : String(input);
    const raw = typeof init?.body === 'string' ? init.body : '{}';
    const body = JSON.parse(raw) as Record<string, unknown>;
    if (target.startsWith('https://challenges.cloudflare.com/turnstile/v0/siteverify')) {
      siteverifyBodies.push(body);
      if (state.siteverify === 'error') return reply(new Response('lỗi', { status: 500 }));
      return reply(Response.json(state.siteverify));
    }
    if (target === 'https://api.resend.com/emails') {
      sent.push(body as (typeof sent)[number]);
      if (state.mailOk === 'throw') return Promise.reject(new TypeError('mạng lỗi'));
      return reply(
        state.mailOk ? Response.json({ id: 'mail-1' }) : new Response('lỗi', { status: 500 }),
      );
    }
    return Promise.reject(new Error(`fetch ngoài dự kiến: ${target}`));
  };
  const app = createApp({ ...realDeps(), clock: { nowMs: () => now }, fetcher });
  const testEnv = {
    ...env,
    ENV: 'production',
    SETUP_TOKEN: TOKEN,
    ...RECOVERY_VARS,
    RATE_LIMIT_API: fakeRateLimit(),
    RATE_LIMIT_AUTH: fakeRateLimit(),
    ASSETS: fakeAssets,
    ...overrides,
  } as unknown as Env;

  async function call(
    method: string,
    path: string,
    opts: { body?: unknown; session?: string; recovery?: string; ip?: string | null } = {},
  ) {
    const headers: Record<string, string> = { 'User-Agent': 'Mozilla/5.0 (iPhone) Safari/605.1' };
    if (method !== 'GET') headers.Origin = ORIGIN;
    if (opts.ip !== null) headers['CF-Connecting-IP'] = opts.ip ?? '203.0.113.7';
    if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
    const cookies = [
      opts.session && `__Host-session=${opts.session}`,
      opts.recovery && `__Host-recovery=${opts.recovery}`,
    ].filter(Boolean);
    if (cookies.length) headers.Cookie = cookies.join('; ');
    return app.request(
      url(path),
      { method, headers, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) },
      testEnv,
    );
  }

  const json = (res: Response) => res.json<Record<string, unknown>>();
  const options = async (res: Response) => (await json(res)).options as Record<string, unknown>;
  const cookieOf = (res: Response, name: string) =>
    new RegExp(`${name}=([^;]*)`).exec(res.headers.get('Set-Cookie') ?? '')?.[1];

  /** Thiết lập Penn, rồi tạo bộ 10 mã (có xác minh lại). */
  async function setupWithCodes() {
    const device = await softAuthenticator(ORIGIN);
    const displayName = 'Penn';
    const opts = await options(
      await call('POST', '/api/auth/setup/options', { body: { setupToken: TOKEN, displayName } }),
    );
    const setup = await call('POST', '/api/auth/setup/verify', {
      body: { setupToken: TOKEN, displayName, response: await device.create(opts) },
    });
    const session = cookieOf(setup, '__Host-session');
    if (!session) throw new Error('không có phiên');
    const codes = await newCodes(session, device);
    return { device, session, codes };
  }

  async function newCodes(session: string, device: Awaited<ReturnType<typeof softAuthenticator>>) {
    const reauthOpts = await options(
      await call('POST', '/api/account/reauth/options', {
        session,
        body: { purpose: 'replace_recovery' },
      }),
    );
    const res = await call('POST', '/api/account/recovery-codes', {
      session,
      body: { reauth: await device.get(reauthOpts) },
    });
    expect(res.status).toBe(201);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    return (await json(res)).codes as string[];
  }

  const recover = (code: string, ip?: string | null) =>
    call('POST', '/api/auth/recovery', { body: { code, turnstileToken: 'tok' }, ip });

  return {
    call,
    json,
    options,
    cookieOf,
    setupWithCodes,
    newCodes,
    recover,
    sent,
    siteverifyBodies,
    state,
    advance: (ms: number) => {
      now += ms;
    },
  };
}

/** Đổi một ký tự trong phần bí mật (ký tự cuối) để mã sai mà vẫn đúng định dạng. */
const wrong = (code: string) => code.slice(0, -1) + (code.endsWith('A') ? 'B' : 'A');

describe('cấu hình', () => {
  it('trả site key công khai; thiếu cấu hình thì luồng tắt (503)', async () => {
    const h = harness();
    expect(await h.json(await h.call('GET', '/api/auth/recovery/config'))).toEqual({
      siteKey: '0x-site-key-test',
    });
    const off = harness({ IP_HASH_KEY: '' });
    expect((await off.call('GET', '/api/auth/recovery/config')).status).toBe(503);
    const res = await off.recover('X'.repeat(44));
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ error: { code: 'recovery_unavailable' } });
  });
});

describe('tạo bộ mã', () => {
  it('10 mã khác nhau, hiện một lần; tóm tắt 10/10; bộ mới làm bộ cũ hết hiệu lực', async () => {
    const h = harness();
    const { device, session, codes } = await h.setupWithCodes();
    expect(codes).toHaveLength(10);
    expect(new Set(codes).size).toBe(10);
    for (const c of codes) expect(c).toMatch(/^[A-Z2-7]{4}(-[A-Z0-9]{4}){10}$/);
    const status = await h.json(await h.call('GET', '/api/account/recovery-codes', { session }));
    expect(status.summary).toMatchObject({ total: 10, remaining: 10 });
    // Không có đường nào đọc lại mã thô.
    expect(JSON.stringify(status)).not.toContain(codes[0]);

    const fresh = await h.newCodes(session, device);
    expect((await h.recover(codes[0] ?? '')).status).toBe(400);
    expect((await h.recover(fresh[0] ?? '')).status).toBe(200);
  });
});

describe('đăng nhập bằng mã khôi phục', () => {
  it('mã đúng: cookie khôi phục 5 phút, chỉ để tạo passkey; xong thì có phiên thường', async () => {
    const h = harness();
    const { codes } = await h.setupWithCodes();
    const res = await h.recover(codes[3] ?? '');
    expect(res.status).toBe(200);
    const setCookie = res.headers.get('Set-Cookie') ?? '';
    expect(setCookie).toMatch(/__Host-recovery=[A-Za-z0-9_-]{43}/);
    expect(setCookie).toMatch(/Max-Age=300/);
    expect(setCookie).toMatch(/HttpOnly/);
    expect(setCookie).toMatch(/Secure/);
    expect(setCookie).toMatch(/SameSite=Strict/);
    expect(setCookie).toMatch(/Path=\//);
    expect(setCookie).not.toMatch(/__Host-session/);
    const recovery = h.cookieOf(res, '__Host-recovery') ?? '';

    // Cookie khôi phục không mở được API tài khoản, kể cả khi đặt vào tên cookie phiên.
    expect((await h.call('GET', '/api/account/me', { recovery })).status).toBe(401);
    expect((await h.call('GET', '/api/account/me', { session: recovery })).status).toBe(401);

    // Siteverify nhận đúng token và IP người gọi.
    expect(h.siteverifyBodies.at(-1)).toMatchObject({ response: 'tok', remoteip: '203.0.113.7' });
    // Email báo dùng mã: không chứa mã.
    expect(h.sent).toHaveLength(1);
    expect(h.sent[0]?.to).toEqual(['penn@example.com']);
    expect(JSON.stringify(h.sent[0])).not.toContain((codes[3] ?? '').slice(-9));

    const phone = await softAuthenticator(ORIGIN);
    const opts = await h.options(
      await h.call('POST', '/api/auth/recovery/passkey/options', { recovery }),
    );
    const done = await h.call('POST', '/api/auth/recovery/passkey/verify', {
      recovery,
      body: { response: await phone.create(opts) },
    });
    expect(done.status).toBe(200);
    const doneCookies = done.headers.get('Set-Cookie') ?? '';
    expect(doneCookies).toMatch(/__Host-recovery=;/);
    const session = h.cookieOf(done, '__Host-session') ?? '';
    expect((await h.call('GET', '/api/account/me', { session })).status).toBe(200);

    // Phiên khôi phục đã dùng: không tạo thêm passkey được.
    expect((await h.call('POST', '/api/auth/recovery/passkey/options', { recovery })).status).toBe(
      403,
    );

    const log = await h.json(await h.call('GET', '/api/account/login-log', { session }));
    expect(log.entries).toContainEqual(
      expect.objectContaining({ method: 'recovery', result: 'ok' }),
    );
    expect(log.events).toEqual([expect.objectContaining({ event: 'passkey_added' })]);
    const status = await h.json(await h.call('GET', '/api/account/recovery-codes', { session }));
    expect(status.summary).toMatchObject({ total: 10, remaining: 9 });
  });

  it('mã đã dùng không dùng lại được; chữ thường và dấu cách vẫn nhận', async () => {
    const h = harness();
    const { codes } = await h.setupWithCodes();
    const code = codes[0] ?? '';
    expect((await h.recover(` ${code.toLowerCase().replaceAll('-', ' ')} `)).status).toBe(200);
    const again = await h.recover(code);
    expect(again.status).toBe(400);
    expect(await again.json()).toMatchObject({ error: { code: 'recovery_invalid' } });
  });

  it('phiên khôi phục hết hạn sau 5 phút', async () => {
    const h = harness();
    const { codes } = await h.setupWithCodes();
    const recovery = h.cookieOf(await h.recover(codes[1] ?? ''), '__Host-recovery') ?? '';
    h.advance(5 * MIN);
    const res = await h.call('POST', '/api/auth/recovery/passkey/options', { recovery });
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ error: { code: 'recovery_expired' } });
  });

  it('email lỗi vẫn cho khôi phục, ghi email_failed để MSecurity cảnh báo', async () => {
    const h = harness();
    const { session, codes } = await h.setupWithCodes();
    h.state.mailOk = false;
    expect((await h.recover(codes[2] ?? '')).status).toBe(200);
    const log = await h.json(await h.call('GET', '/api/account/login-log', { session }));
    expect(log.events).toEqual([expect.objectContaining({ event: 'email_failed' })]);
  });

  it('Resend lỗi mạng: vẫn trả phiên khôi phục kèm cookie', async () => {
    const h = harness();
    const { session, codes } = await h.setupWithCodes();
    h.state.mailOk = 'throw';
    const res = await h.recover(codes[2] ?? '');
    expect(res.status).toBe(200);
    expect(res.headers.get('Set-Cookie')).toContain('__Host-recovery=');
    const log = await h.json(await h.call('GET', '/api/account/login-log', { session }));
    expect(log.events).toEqual([expect.objectContaining({ event: 'email_failed' })]);
  });

  it('thiếu cấu hình Resend: coi như email lỗi', async () => {
    const h = harness({ RESEND_API_KEY: '' });
    const { session, codes } = await h.setupWithCodes();
    expect((await h.recover(codes[2] ?? '')).status).toBe(200);
    expect(h.sent).toEqual([]);
    const log = await h.json(await h.call('GET', '/api/account/login-log', { session }));
    expect(log.events).toEqual([expect.objectContaining({ event: 'email_failed' })]);
  });
});

describe('Turnstile', () => {
  it('token bị từ chối: 403, không đếm lần sai; Siteverify lỗi: 503', async () => {
    const h = harness();
    const { codes } = await h.setupWithCodes();
    h.state.siteverify = { success: false };
    for (let i = 0; i < 6; i++) expect((await h.recover(wrong(codes[0] ?? ''))).status).toBe(403);
    h.state.siteverify = { success: true, hostname: 'evil.example', action: 'recovery' };
    expect((await h.recover(codes[0] ?? '')).status).toBe(403);
    h.state.siteverify = { success: true, hostname: 'run-planner.test', action: 'login' };
    expect((await h.recover(codes[0] ?? '')).status).toBe(403);
    h.state.siteverify = 'error';
    const down = await h.recover(codes[0] ?? '');
    expect(down.status).toBe(503);
    expect(await down.json()).toMatchObject({ error: { code: 'turnstile_unavailable' } });
    h.state.siteverify = { success: true, hostname: 'run-planner.test', action: 'recovery' };
    expect((await h.recover(codes[0] ?? '')).status).toBe(200);
  });

  it('production thiếu CF-Connecting-IP: từ chối trước Siteverify', async () => {
    const h = harness();
    const { codes } = await h.setupWithCodes();
    expect((await h.recover(codes[0] ?? '', null)).status).toBe(403);
    expect(h.siteverifyBodies).toEqual([]);
  });

  it('body sai: thiếu token, mã quá dài', async () => {
    const h = harness();
    expect((await h.call('POST', '/api/auth/recovery', { body: { code: 'x' } })).status).toBe(400);
    const long = await h.call('POST', '/api/auth/recovery', {
      body: { code: 'A'.repeat(129), turnstileToken: 'tok' },
    });
    expect(long.status).toBe(400);
  });
});

describe('khoá 15 phút sau 5 lần sai', () => {
  it('lần 5 khoá đúng 15 phút; trong lúc khoá mã đúng cũng bị chặn; IP khác không bị ảnh hưởng', async () => {
    const h = harness();
    const { session, codes } = await h.setupWithCodes();
    const good = codes[5] ?? '';
    for (let i = 1; i <= 4; i++) {
      const res = await h.recover(wrong(good));
      expect(res.status).toBe(400);
      h.advance(MIN);
    }
    const fifth = await h.recover(wrong(good)); // 00:04 → khoá tới 00:19
    expect(fifth.status).toBe(429);
    expect(await fifth.json()).toMatchObject({ error: { code: 'recovery_locked' } });

    h.advance(MIN);
    expect((await h.recover(good)).status).toBe(429);
    // Mã sai định dạng hay không tồn tại cũng bị chặn như nhau.
    expect((await h.recover('khong-phai-ma')).status).toBe(429);
    // IP khác vẫn thử được (khoá theo IP, bản 2).
    expect((await h.recover(wrong(good), '198.51.100.9')).status).toBe(400);

    h.advance(14 * MIN - 1); // 00:18:59.999
    expect((await h.recover(good)).status).toBe(429);
    h.advance(1); // 00:19:00
    expect((await h.recover(good)).status).toBe(200);

    const log = await h.json(await h.call('GET', '/api/account/login-log', { session }));
    const results = (log.entries as { method: string; result: string }[])
      .filter((e) => e.method === 'recovery')
      .map((e) => e.result);
    // Của Penn: 1 ok, 2 lần bị chặn (mã đúng lúc khoá), 6 lần sai (5 + 1 từ IP khác). Lượt bị chặn
    // với mã không tra được không gắn với ai. Ba lượt lúc 00:05 cùng thời điểm nên không so thứ tự.
    expect(results.toSorted()).toEqual([
      'fail',
      'fail',
      'fail',
      'fail',
      'fail',
      'fail',
      'locked',
      'locked',
      'ok',
    ]);
    expect(results[0]).toBe('ok');
  });

  it('mã sai định dạng và vị trí không tồn tại cũng được đếm', async () => {
    const h = harness();
    await h.setupWithCodes();
    for (let i = 0; i < 4; i++) expect((await h.recover('sai-dinh-dang')).status).toBe(400);
    expect((await h.recover('A'.repeat(16) + '01' + 'A'.repeat(26))).status).toBe(429);
  });

  it('IPv6 cùng /64 chung một hạn mức', async () => {
    const h = harness();
    const { codes } = await h.setupWithCodes();
    for (let i = 0; i < 5; i++) await h.recover(wrong(codes[0] ?? ''), `2001:db8:1:2::${i + 1}`);
    expect((await h.recover(codes[0] ?? '', '2001:db8:1:2:ffff::9')).status).toBe(429);
    expect((await h.recover(codes[0] ?? '', '2001:db8:1:3::1')).status).toBe(200);
  });
});
