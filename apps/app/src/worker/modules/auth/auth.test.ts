import { resetAllUsers } from '@run-planner/db/testing';
import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp, realDeps, type AppDeps } from '../../index';
import { ORIGIN, fakeAssets, fakeRateLimit, url } from '../../testing/fake-env';
import { softAuthenticator } from '../../testing/soft-authenticator';

/*
 * Tích hợp đầy đủ trong runtime Workers: route → service → @simplewebauthn/server (thật) → D1 local.
 * Authenticator bằng phần mềm ký thật, nên mọi kiểm tra chữ ký, challenge, origin, RP ID đều chạy.
 */

// D1 local KHÔNG cô lập theo từng test (chỉ theo file): thiết lập lần đầu cần bảng users trống.
beforeEach(() => resetAllUsers(env.DB));

const TOKEN = 'thiet-lap-test-0123456789abcdef0123456789'; // gitleaks:allow (giá trị test, không phải secret)
const START = Date.parse('2026-12-08T00:00:00.000Z');
const DAY = 24 * 60 * 60 * 1000;

function harness(overrides: Record<string, unknown> = {}, deps: Partial<AppDeps> = {}) {
  let now = START;
  const app = createApp({ ...realDeps(), clock: { nowMs: () => now }, ...deps });
  const testEnv = {
    ...env,
    ENV: 'production',
    SETUP_TOKEN: TOKEN,
    RATE_LIMIT_API: fakeRateLimit(),
    RATE_LIMIT_AUTH: fakeRateLimit(),
    ASSETS: fakeAssets,
    ...overrides,
  } as unknown as Env;

  async function call(
    method: string,
    path: string,
    opts: { body?: unknown; cookie?: string; origin?: string; raw?: string } = {},
  ) {
    const headers: Record<string, string> = { 'User-Agent': 'Mozilla/5.0 (iPhone) Safari/605.1' };
    if (method !== 'GET') headers.Origin = opts.origin ?? ORIGIN;
    if (opts.body !== undefined || opts.raw !== undefined)
      headers['Content-Type'] = 'application/json';
    if (opts.cookie) headers.Cookie = `__Host-session=${opts.cookie}`;
    return app.request(
      url(path),
      {
        method,
        headers,
        body: opts.raw ?? (opts.body === undefined ? undefined : JSON.stringify(opts.body)),
      },
      testEnv,
    );
  }

  const json = (res: Response) => res.json<Record<string, unknown>>();
  const options = async (res: Response) => (await json(res)).options as Record<string, unknown>;

  /** Giá trị cookie phiên trong Set-Cookie. */
  function sessionOf(res: Response): string {
    const m = /__Host-session=([^;]+)/.exec(res.headers.get('Set-Cookie') ?? '');
    if (!m?.[1]) throw new Error('không có cookie phiên');
    return m[1];
  }

  async function setup(displayName = 'Penn') {
    const device = await softAuthenticator(ORIGIN);
    const opts = await options(
      await call('POST', '/api/auth/setup/options', { body: { setupToken: TOKEN, displayName } }),
    );
    const response = await device.create(opts);
    const res = await call('POST', '/api/auth/setup/verify', {
      body: { setupToken: TOKEN, displayName, response },
    });
    expect(res.status).toBe(200);
    return { device, cookie: sessionOf(res), res };
  }

  async function login(device: Awaited<ReturnType<typeof softAuthenticator>>) {
    const opts = await options(await call('POST', '/api/auth/login/options'));
    return call('POST', '/api/auth/login/verify', { body: { response: await device.get(opts) } });
  }

  /** Xác minh passkey lại cho một thao tác: body `{ reauth }` của thao tác đó. */
  async function reauth(
    cookie: string,
    device: Awaited<ReturnType<typeof softAuthenticator>>,
    purpose: 'replace_recovery' | 'add_passkey' | 'remove_passkey',
  ) {
    const opts = await options(
      await call('POST', '/api/account/reauth/options', { cookie, body: { purpose } }),
    );
    return { reauth: await device.get(opts) };
  }

  return {
    call,
    json,
    options,
    sessionOf,
    setup,
    login,
    reauth,
    advance: (ms: number) => {
      now += ms;
    },
  };
}

describe('thiết lập lần đầu bằng SETUP_TOKEN', () => {
  it('tạo người dùng, passkey và phiên; /me trả đúng người', async () => {
    const h = harness();
    const { cookie } = await h.setup('Penn');
    const me = await h.call('GET', '/api/account/me', { cookie });
    expect(me.status).toBe(200);
    expect((await h.json(me)).user).toMatchObject({ displayName: 'Penn' });
  });

  it('SETUP_TOKEN chỉ dùng được một lần: đã có người dùng thì đóng (409)', async () => {
    const h = harness();
    await h.setup();
    const again = await h.call('POST', '/api/auth/setup/options', {
      body: { setupToken: TOKEN, displayName: 'Kẻ lạ' },
    });
    expect(again.status).toBe(409);
    expect(await h.json(again)).toMatchObject({ error: { code: 'setup_closed' } });
  });

  it('không tạo được passkey khi đã có passkey mà không đăng nhập (verify cũng bị chặn)', async () => {
    const h = harness();
    // Lấy options trước khi có người dùng, rồi người khác thiết lập xong trước.
    const opts = await h.options(
      await h.call('POST', '/api/auth/setup/options', {
        body: { setupToken: TOKEN, displayName: 'Chậm' },
      }),
    );
    await h.setup('Penn');
    const late = await softAuthenticator(ORIGIN);
    const res = await h.call('POST', '/api/auth/setup/verify', {
      body: { setupToken: TOKEN, displayName: 'Chậm', response: await late.create(opts) },
    });
    expect(res.status).toBe(409);
  });

  it('sai mã thì 403; không đặt SETUP_TOKEN thì 404 như route không tồn tại', async () => {
    const wrong = await harness().call('POST', '/api/auth/setup/options', {
      body: { setupToken: 'sai'.repeat(12), displayName: 'X' },
    });
    expect(wrong.status).toBe(403);
    const off = await harness({ SETUP_TOKEN: '' }).call('POST', '/api/auth/setup/options', {
      body: { setupToken: TOKEN, displayName: 'X' },
    });
    expect(off.status).toBe(404);
    expect(await off.json()).toMatchObject({ error: { code: 'not_found' } });
  });

  it('origin trong clientDataJSON khác host thì từ chối', async () => {
    const h = harness();
    const device = await softAuthenticator(ORIGIN);
    const opts = await h.options(
      await h.call('POST', '/api/auth/setup/options', {
        body: { setupToken: TOKEN, displayName: 'P' },
      }),
    );
    const res = await h.call('POST', '/api/auth/setup/verify', {
      body: {
        setupToken: TOKEN,
        displayName: 'P',
        response: await device.create(opts, 'https://evil.test'),
      },
    });
    expect(res.status).toBe(400);
  });

  it('thiếu xác minh người dùng (không Face ID) thì từ chối', async () => {
    const h = harness();
    const device = await softAuthenticator(ORIGIN, { userVerified: false });
    const opts = await h.options(
      await h.call('POST', '/api/auth/setup/options', {
        body: { setupToken: TOKEN, displayName: 'P' },
      }),
    );
    const res = await h.call('POST', '/api/auth/setup/verify', {
      body: { setupToken: TOKEN, displayName: 'P', response: await device.create(opts) },
    });
    expect(res.status).toBe(400);
  });
});

describe('cookie phiên (SECURITY §1)', () => {
  it('HttpOnly, Secure, SameSite=Strict, Path=/, 30 ngày, không Domain; ID 256 bit', async () => {
    const { res, cookie } = await harness().setup();
    const header = res.headers.get('Set-Cookie') ?? '';
    expect(header).toMatch(/^__Host-session=/);
    for (const flag of ['HttpOnly', 'Secure', 'SameSite=Strict', 'Path=/', 'Max-Age=2592000']) {
      expect(header).toContain(flag);
    }
    expect(header).not.toMatch(/Domain=/i);
    expect(cookie).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it('D1 chỉ lưu hash của ID phiên', async () => {
    const { cookie } = await harness().setup();
    const { results } = await env.DB.prepare('SELECT id_hash FROM sessions').all<{
      id_hash: string;
    }>();
    expect(results).toHaveLength(1);
    expect(results[0]?.id_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(results[0]?.id_hash).not.toBe(cookie);
  });

  it('đăng xuất: thu hồi phiên và xoá cookie (Max-Age=0)', async () => {
    const h = harness();
    const { cookie } = await h.setup();
    const out = await h.call('POST', '/api/auth/logout', { cookie });
    expect(out.status).toBe(204);
    expect(out.headers.get('Set-Cookie')).toMatch(/__Host-session=;.*Max-Age=0/);
    expect(out.headers.get('Set-Cookie')).toMatch(/__Host-recovery=;.*Max-Age=0/);
    expect((await h.call('GET', '/api/account/me', { cookie })).status).toBe(401);
  });
});

describe('đăng nhập bằng passkey', () => {
  it('đăng nhập lại sau khi đăng xuất; mỗi lần cấp ID phiên mới', async () => {
    const h = harness();
    const { device, cookie } = await h.setup();
    await h.call('POST', '/api/auth/logout', { cookie });
    const res = await h.login(device);
    expect(res.status).toBe(200);
    const fresh = h.sessionOf(res);
    expect(fresh).not.toBe(cookie);
    expect((await h.call('GET', '/api/account/me', { cookie: fresh })).status).toBe(200);
  });

  it('challenge chỉ dùng một lần: gửi lại đúng response cũ thì từ chối', async () => {
    const h = harness();
    const { device } = await h.setup();
    const opts = await h.options(await h.call('POST', '/api/auth/login/options'));
    const response = await device.get(opts);
    expect((await h.call('POST', '/api/auth/login/verify', { body: { response } })).status).toBe(
      200,
    );
    expect((await h.call('POST', '/api/auth/login/verify', { body: { response } })).status).toBe(
      400,
    );
  });

  it('passkey lạ thì 400 và ghi nhật ký thất bại không gắn người dùng', async () => {
    const h = harness();
    await h.setup();
    const stranger = await softAuthenticator(ORIGIN);
    await stranger.create({ challenge: 'x', user: { id: 'eA' } });
    expect((await h.login(stranger)).status).toBe(400);
    const { results } = await env.DB.prepare(
      "SELECT user_id FROM login_log WHERE result = 'fail'",
    ).all<{ user_id: string | null }>();
    expect(results).toEqual([{ user_id: null }]);
  });

  it('bộ đếm chữ ký lùi lại (nghi sao chép khoá) thì từ chối', async () => {
    const h = harness();
    const { device } = await h.setup();
    expect((await h.login(device)).status).toBe(200);
    expect((await h.login(device)).status).toBe(200);
    device.setSignCount(0);
    expect((await h.login(device)).status).toBe(400);
  });

  it('userHandle trong response không phải chủ passkey thì từ chối (WebAuthn L3 §7.2)', async () => {
    const h = harness();
    const { device } = await h.setup();
    const opts = await h.options(await h.call('POST', '/api/auth/login/options'));
    const response = await device.get(opts);
    // userHandle không nằm trong dữ liệu được ký: đổi nó vẫn giữ chữ ký hợp lệ.
    const forged = {
      ...response,
      response: { ...response.response, userHandle: 'a2hhYy1uZ3VvaQ' },
    };
    const res = await h.call('POST', '/api/auth/login/verify', { body: { response: forged } });
    expect(res.status).toBe(400);
  });

  it('passkey bị xoá giữa lúc xác minh và lúc ghi thì không cấp phiên', async () => {
    const real = realDeps().ceremony;
    const h = harness(
      {},
      {
        ceremony: {
          ...real,
          // Máy khác xoá passkey ngay sau khi chữ ký được xác minh.
          async verifyAuthentication(input) {
            const verified = await real.verifyAuthentication(input);
            await env.DB.prepare('DELETE FROM credentials').run();
            return verified;
          },
        },
      },
    );
    const { device } = await h.setup();
    const before = await env.DB.prepare('SELECT COUNT(*) AS n FROM sessions').first<{
      n: number;
    }>();
    const res = await h.login(device);
    expect(res.status).toBe(400);
    expect(res.headers.get('Set-Cookie')).toBeNull();
    const after = await env.DB.prepare('SELECT COUNT(*) AS n FROM sessions').first<{ n: number }>();
    expect(after?.n).toBe(before?.n);
  });

  it('body sai thì 400, quá 16 KB thì 413', async () => {
    const h = harness();
    expect((await h.call('POST', '/api/auth/login/verify', { body: { response: 1 } })).status).toBe(
      400,
    );
    expect((await h.call('POST', '/api/auth/login/verify', { raw: '{bad' })).status).toBe(400);
    const big = await h.call('POST', '/api/auth/login/verify', { raw: `"${'a'.repeat(17_000)}"` });
    expect(big.status).toBe(413);
  });
});

describe('nhật ký đăng nhập của tài khoản', () => {
  it('chỉ trả lượt của người đang đăng nhập, mới nhất trước và không lưu cache', async () => {
    const h = harness({ ENV: 'test' });
    const path = '/api/account/login-log';
    expect((await h.call('GET', path)).status).toBe(401);
    const { device, cookie } = await h.setup();
    const other = h.sessionOf(await h.call('POST', '/api/__test__/session', { body: {} }));
    h.advance(1_000);
    expect((await h.login(device)).status).toBe(200);

    const listing = await h.call('GET', path, { cookie });
    expect(listing.status).toBe(200);
    expect(listing.headers.get('Cache-Control')).toBe('no-store');
    const entry = {
      id: expect.any(String) as unknown,
      at: new Date(START).toISOString(),
      method: 'passkey',
      result: 'ok',
      deviceLabel: 'Safari · iPhone',
      country: null,
    };
    expect(await h.json(listing)).toEqual({
      entries: [{ ...entry, at: new Date(START + 1_000).toISOString() }, entry],
      events: [],
    });
    expect(await h.json(await h.call('GET', path, { cookie: other }))).toEqual({
      entries: [],
      events: [],
    });
  });
});

describe('phiên hết hạn hoặc bị thu hồi thì 401 ngay', () => {
  it('quá 30 ngày thì 401', async () => {
    const h = harness();
    const { cookie } = await h.setup();
    h.advance(30 * DAY - 1000);
    expect((await h.call('GET', '/api/account/me', { cookie })).status).toBe(200);
    h.advance(1000);
    expect((await h.call('GET', '/api/account/me', { cookie })).status).toBe(401);
  });

  it('thu hồi một phiên, và "đăng xuất mọi thiết bị khác"', async () => {
    const h = harness();
    const { device, cookie: phone } = await h.setup();
    const laptop = h.sessionOf(await h.login(device));
    const tablet = h.sessionOf(await h.login(device));

    const list = await h.json(await h.call('GET', '/api/account/sessions', { cookie: phone }));
    const sessions = list.sessions as { id: string; current: boolean }[];
    expect(sessions).toHaveLength(3);
    expect(sessions.filter((s) => s.current)).toHaveLength(1);

    const laptopId = sessions.find((s) => !s.current)?.id ?? '';
    expect(
      (await h.call('POST', `/api/account/sessions/${laptopId}/revoke`, { cookie: phone })).status,
    ).toBe(204);
    const stillOk = [laptop, tablet].map((c) => h.call('GET', '/api/account/me', { cookie: c }));
    expect((await Promise.all(stillOk)).map((r) => r.status).sort()).toEqual([200, 401]);

    const others = await h.call('POST', '/api/account/sessions/revoke-others', { cookie: phone });
    expect(await others.json()).toEqual({ revoked: 1 });
    expect((await h.call('GET', '/api/account/me', { cookie: tablet })).status).toBe(401);
    expect((await h.call('GET', '/api/account/me', { cookie: laptop })).status).toBe(401);
    expect((await h.call('GET', '/api/account/me', { cookie: phone })).status).toBe(200);
  });
});

describe('thêm passkey từ thiết bị đã đăng nhập', () => {
  it('cần phiên; thêm được passkey thứ hai rồi đăng nhập bằng nó; không xoá được passkey cuối', async () => {
    const h = harness();
    expect((await h.call('POST', '/api/account/passkeys/options')).status).toBe(401);

    const { device, cookie } = await h.setup();
    const opts = await h.options(
      await h.call('POST', '/api/account/passkeys/options', {
        cookie,
        body: await h.reauth(cookie, device, 'add_passkey'),
      }),
    );
    const laptop = await softAuthenticator(ORIGIN);
    const added = await h.call('POST', '/api/account/passkeys/verify', {
      cookie,
      body: { response: await laptop.create(opts) },
    });
    expect(added.status).toBe(201);
    expect((await h.login(laptop)).status).toBe(200);

    const list = await h.json(await h.call('GET', '/api/account/passkeys', { cookie }));
    const passkeys = list.passkeys as { id: string }[];
    expect(passkeys).toHaveLength(2);
    const [first, second] = passkeys;
    const removed = await h.call('DELETE', `/api/account/passkeys/${first?.id}`, {
      cookie,
      body: await h.reauth(cookie, laptop, 'remove_passkey'),
    });
    expect(removed.status).toBe(204);
    const last = await h.call('DELETE', `/api/account/passkeys/${second?.id}`, {
      cookie,
      body: await h.reauth(cookie, laptop, 'remove_passkey'),
    });
    expect(last.status).toBe(409);
    expect(await last.json()).toMatchObject({ error: { code: 'last_passkey' } });

    // Thêm passkey ghi sự kiện vào nhật ký MSecurity.
    const log = await h.json(await h.call('GET', '/api/account/login-log', { cookie }));
    expect(log.events).toEqual([expect.objectContaining({ event: 'passkey_added' })]);
  });

  it('options thêm passkey loại trừ passkey đã có (không đăng ký lại trên cùng máy)', async () => {
    const h = harness();
    const { device, cookie } = await h.setup();
    const opts = await h.options(
      await h.call('POST', '/api/account/passkeys/options', {
        cookie,
        body: await h.reauth(cookie, device, 'add_passkey'),
      }),
    );
    expect(opts.excludeCredentials).toEqual([expect.objectContaining({ id: device.credentialId })]);
  });

  it('challenge đăng ký gắn với phiên: phiên khác (kể cả của người khác) không dùng được', async () => {
    const h = harness({ ENV: 'test' }); // bật /api/__test__/session để có người dùng thứ hai
    const { device, cookie } = await h.setup();
    const opts = await h.options(
      await h.call('POST', '/api/account/passkeys/options', {
        cookie,
        body: await h.reauth(cookie, device, 'add_passkey'),
      }),
    );
    const other = (await h.json(await h.call('POST', '/api/__test__/session', { body: {} })))
      .sessionId as string;
    const sameUserOtherSession = h.sessionOf(await h.login(device));
    const laptop = await softAuthenticator(ORIGIN);
    const response = await laptop.create(opts);
    for (const thief of [other, sameUserOtherSession]) {
      const stolen = await h.call('POST', '/api/account/passkeys/verify', {
        cookie: thief,
        body: { response },
      });
      expect(stolen.status).toBe(400);
    }
    // Challenge của phiên A không bị tiêu: chính phiên đó vẫn dùng được.
    const mine = await h.call('POST', '/api/account/passkeys/verify', {
      cookie,
      body: { response },
    });
    expect(mine.status).toBe(201);
  });
});

describe('xác minh passkey lại trước thao tác nhạy cảm', () => {
  it('thiếu, sai mục đích, dùng lại hay ký từ phiên khác đều bị từ chối', async () => {
    const h = harness();
    const { device, cookie } = await h.setup();
    const otherSession = h.sessionOf(await h.login(device));
    const passkeys = (await h.json(await h.call('GET', '/api/account/passkeys', { cookie })))
      .passkeys as { id: string }[];
    const id = passkeys[0]?.id;

    // Thiếu reauth: body sai.
    expect((await h.call('POST', '/api/account/passkeys/options', { cookie })).status).toBe(400);
    expect((await h.call('DELETE', `/api/account/passkeys/${id}`, { cookie })).status).toBe(400);
    // Sai mục đích.
    const forAdd = await h.reauth(cookie, device, 'add_passkey');
    const wrong = await h.call('POST', '/api/account/recovery-codes', { cookie, body: forAdd });
    expect(wrong.status).toBe(403);
    expect(await wrong.json()).toMatchObject({ error: { code: 'reauth_failed' } });
    // Challenge của phiên này, gửi từ phiên khác.
    const signed = await h.reauth(cookie, device, 'replace_recovery');
    const elsewhere = await h.call('POST', '/api/account/recovery-codes', {
      cookie: otherSession,
      body: signed,
    });
    expect(elsewhere.status).toBe(403);
    // Đúng phiên thì qua, dùng lại thì không.
    expect(
      (await h.call('POST', '/api/account/recovery-codes', { cookie, body: signed })).status,
    ).toBe(201);
    expect(
      (await h.call('POST', '/api/account/recovery-codes', { cookie, body: signed })).status,
    ).toBe(403);
  });

  it('challenge xác minh lại hết hạn sau 5 phút', async () => {
    const h = harness();
    const { device, cookie } = await h.setup();
    const signed = await h.reauth(cookie, device, 'replace_recovery');
    h.advance(5 * 60 * 1000);
    expect(
      (await h.call('POST', '/api/account/recovery-codes', { cookie, body: signed })).status,
    ).toBe(403);
  });
});
