import { PushConfigSchema, PushMessageSchema } from '@run-planner/contracts';
import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { createApp, isMorningReminderRun, realDeps } from '../../index';
import { fakeEnv, ORIGIN, url } from '../../testing/fake-env';
import { pushMessage } from './message';
import { sendPush } from './sender';
import { createNotificationsService } from './service';
import { base64UrlDecode, base64UrlEncode, importVapidKey, vapidAuthorization } from './vapid';

async function vapidKeys() {
  const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
    'sign',
    'verify',
  ])) as CryptoKeyPair;
  const jwk = (await crypto.subtle.exportKey('jwk', pair.privateKey)) as JsonWebKey;
  const raw = new Uint8Array((await crypto.subtle.exportKey('raw', pair.publicKey)) as ArrayBuffer);
  return { publicKey: base64UrlEncode(raw), privateKey: jwk.d!, verify: pair.publicKey };
}

const endpoint = 'https://web.push.apple.com/QGuQyavXutnMrXp_g';
const subscription = { endpoint, p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) };
const silentLog = { info: () => {}, warn: () => {}, error: () => {} };

describe('VAPID (T30)', () => {
  it('ký JWT ES256 kiểm được bằng khoá công khai, có aud, exp ≤ 1 giờ và sub', async () => {
    const keys = await vapidKeys();
    const key = await importVapidKey(keys);
    expect(key).not.toBeNull();
    const now = Date.parse('2026-12-18T23:00:00Z');
    const header = await vapidAuthorization(endpoint, keys.publicKey, key!, now);
    const match = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/u.exec(header);
    expect(match?.[4]).toBe(keys.publicKey);
    const [, head, body, signature] = match!;
    const valid = await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      keys.verify,
      base64UrlDecode(signature!),
      new TextEncoder().encode(`${head}.${body}`),
    );
    expect(valid).toBe(true);
    const claims = JSON.parse(new TextDecoder().decode(base64UrlDecode(body!))) as {
      aud: string;
      exp: number;
      sub: string;
    };
    expect(claims.aud).toBe('https://web.push.apple.com');
    expect(claims.exp - now / 1000).toBeLessThanOrEqual(3600);
    expect(claims.sub).toMatch(/^https:\/\//u);
  });

  it('khoá sai trả null thay vì ném lỗi', async () => {
    const keys = await vapidKeys();
    expect(await importVapidKey({ ...keys, publicKey: 'A'.repeat(87) })).toBeNull();
  });
});

describe('gửi push (T30)', () => {
  it('push rỗng có TTL; 404/410 là đăng ký chết; lỗi khác giữ lại', async () => {
    const keys = await vapidKeys();
    const key = (await importVapidKey(keys))!;
    const seen: RequestInit[] = [];
    const reply = (status: number) =>
      ((_: unknown, init: RequestInit) => {
        seen.push(init);
        return Promise.resolve(new Response(null, { status }));
      }) as unknown as typeof fetch;
    const vapid = { publicKey: keys.publicKey, key };
    expect(await sendPush(reply(201), subscription, vapid, 0)).toBe('sent');
    expect(await sendPush(reply(410), subscription, vapid, 0)).toBe('gone');
    expect(await sendPush(reply(404), subscription, vapid, 0)).toBe('gone');
    expect(await sendPush(reply(500), subscription, vapid, 0)).toBe('failed');
    const headers = seen[0]!.headers as Record<string, string>;
    expect(headers.TTL).toBe('43200');
    expect(headers.Authorization).toMatch(/^vapid t=/u);
    expect(seen[0]!.body).toBeUndefined();
  });

  it('không gọi endpoint lạ đã lỡ nằm trong D1', async () => {
    const keys = await vapidKeys();
    let called = false;
    const fetcher = (() => {
      called = true;
      return Promise.resolve(new Response(null, { status: 201 }));
    }) as unknown as typeof fetch;
    const outcome = await sendPush(
      fetcher,
      { ...subscription, endpoint: 'https://169.254.169.254/latest' },
      { publicKey: keys.publicKey, key: (await importVapidKey(keys))! },
      0,
    );
    expect(outcome).toBe('gone');
    expect(called).toBe(false);
  });

  it('notify: gửi tới mọi máy, xoá máy đã chết, ghi lỗi máy còn lại', async () => {
    const keys = await vapidKeys();
    const calls: string[] = [];
    const repo = {
      list: () =>
        Promise.resolve([
          subscription,
          { ...subscription, endpoint: 'https://fcm.googleapis.com/fcm/send/gone' },
          { ...subscription, endpoint: 'https://fcm.googleapis.com/fcm/send/down' },
        ]),
      markSent: (e: string) => Promise.resolve(void calls.push(`sent ${e}`)),
      markFailed: (e: string) => Promise.resolve(void calls.push(`failed ${e}`)),
      remove: (e: string) => Promise.resolve(void calls.push(`remove ${e}`)),
    };
    const service = createNotificationsService({
      repo: repo as never,
      pendingCheckins: () => Promise.resolve({ ok: true, value: [] }),
      today: () => '2026-12-19' as never,
      nowMs: () => 0,
      vapid: keys,
      fetcher: ((target: string) =>
        Promise.resolve(
          new Response(null, {
            status: target.endsWith('gone') ? 410 : target.endsWith('down') ? 503 : 201,
          }),
        )) as unknown as typeof fetch,
      log: silentLog,
    });
    expect(await service.notify('workout')).toBe(1);
    expect(calls).toEqual([
      `sent ${endpoint}`,
      'remove https://fcm.googleapis.com/fcm/send/gone',
      'failed https://fcm.googleapis.com/fcm/send/down',
    ]);
  });
});

describe('nội dung thông báo (T30)', () => {
  const easy = {
    title: 'Chạy nhẹ',
    structure: JSON.stringify([
      {
        zone: 'E',
        distanceM: 6800,
        durationS: 2700,
        target: { method: 'rpe', min: 2, max: 3 },
      },
    ]),
    distanceM: 6800,
    durationS: 2700,
  };

  it('buổi sáng nói bài hôm nay; bài chưa có pace ghi giới hạn dừng', () => {
    const message = pushMessage({ hour: 6, workout: easy, pendingCheckin: { id: 'a1' }, badge: 2 });
    expect(message).toEqual({
      title: 'Hôm nay: Chạy nhẹ',
      body: 'Tối đa 45 phút hoặc 6,8 km.',
      url: '/',
      badge: 2,
    });
    expect(PushMessageSchema.safeParse(message).success).toBe(true);
  });

  it('lúc khác nhắc check-in buổi vừa chạy; không có gì thì nội dung chung', () => {
    expect(
      pushMessage({ hour: 19, workout: easy, pendingCheckin: { id: 'a/1' }, badge: 0 }),
    ).toMatchObject({ title: 'Chấm RPE buổi chạy vừa rồi', url: '/activities/a%2F1/checkin' });
    expect(pushMessage({ hour: 19, workout: null, pendingCheckin: null, badge: 0 })).toEqual({
      title: 'Run Planner',
      body: 'Mở app để xem hôm nay.',
      url: '/',
      badge: 0,
    });
  });

  it('cron nhắc bài chỉ ở lượt 23:00 UTC (6:00 giờ Việt Nam)', () => {
    expect(isMorningReminderRun(Date.parse('2026-12-18T23:00:00Z'))).toBe(true);
    expect(isMorningReminderRun(Date.parse('2026-12-18T23:30:00Z'))).toBe(false);
    expect(isMorningReminderRun(Date.parse('2026-12-18T22:00:00Z'))).toBe(false);
  });
});

describe('route /api/push (T30)', () => {
  const now = '2026-12-18T12:00:00.000Z';
  const app = createApp({ ...realDeps(), clock: { nowMs: () => Date.parse(now) } });

  async function owner() {
    const signed = await app.request(
      url('/api/__test__/session'),
      { method: 'POST', headers: { Origin: ORIGIN } },
      fakeEnv({ ENV: 'test', DB: env.DB }),
    );
    return signed.headers.get('Set-Cookie')!.split(';')[0]!;
  }

  const call = (
    path: string,
    cookie: string,
    vars: Record<string, string>,
    init: { method?: string; body?: unknown; origin?: string } = {},
  ) =>
    app.request(
      url(path),
      {
        method: init.method ?? 'GET',
        headers: {
          Origin: init.origin ?? ORIGIN,
          Cookie: cookie,
          'Content-Type': 'application/json',
        },
        ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
      },
      fakeEnv({ DB: env.DB, ...vars }),
    );

  it('đăng ký, kiểm Origin, chặn endpoint lạ, tắt khi thiếu VAPID, trả nội dung', async () => {
    const cookie = await owner();
    const keys = await vapidKeys();
    const vars = { VAPID_PUBLIC_KEY: keys.publicKey, VAPID_PRIVATE_KEY: keys.privateKey };
    const body = {
      endpoint: `${endpoint}/${crypto.randomUUID()}`,
      keys: { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) },
    };

    expect(
      PushConfigSchema.parse(await (await call('/api/push/config', cookie, {})).json()),
    ).toEqual({ publicKey: null });
    expect(
      PushConfigSchema.parse(await (await call('/api/push/config', cookie, vars)).json()),
    ).toEqual({ publicKey: keys.publicKey });
    expect((await call('/api/push/config', '', vars)).status).toBe(401);

    const put = (b: unknown, v: Record<string, string> = vars, origin?: string) =>
      call('/api/push/subscription', cookie, v, {
        method: 'PUT',
        body: b,
        ...(origin ? { origin } : {}),
      });
    expect((await put(body, {})).status).toBe(503);
    expect((await put(body, vars, 'https://evil.test')).status).toBe(403);
    expect((await put({ ...body, endpoint: 'https://169.254.169.254/x' })).status).toBe(400);
    expect((await put({ ...body, endpoint: 'http://fcm.googleapis.com/x' })).status).toBe(400);
    expect((await put(body)).status).toBe(204);

    const other = await owner();
    const taken = await call('/api/push/subscription', other, vars, { method: 'PUT', body });
    expect(taken.status).toBe(409);

    const message = await call('/api/push/message', cookie, vars);
    expect(message.status).toBe(200);
    expect(PushMessageSchema.safeParse(await message.json()).success).toBe(true);

    const del = (origin?: string) =>
      call('/api/push/subscription', cookie, vars, {
        method: 'DELETE',
        body: { endpoint: body.endpoint },
        ...(origin ? { origin } : {}),
      });
    expect((await del('https://evil.test')).status).toBe(403);
    expect((await del()).status).toBe(204);
  });
});
