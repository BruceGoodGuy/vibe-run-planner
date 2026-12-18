import { describe, expect, it } from 'vitest';
import { twoUsers } from '../testing/repos';

const sub = (endpoint: string, p256dh = 'B'.repeat(87)) => ({
  endpoint,
  keys: { p256dh, auth: 'a'.repeat(22) },
});

describe('push_subscriptions (T30)', () => {
  it('lưu, làm mới và xoá theo người dùng; không chiếm endpoint của người khác', async () => {
    const { a, b } = await twoUsers();
    const endpoint = `https://web.push.apple.com/${crypto.randomUUID()}`;
    expect(await a.pushSubscriptions.save(sub(endpoint))).toBe(true);
    expect(await a.pushSubscriptions.save(sub(endpoint, 'C'.repeat(87)))).toBe(true);
    expect(await a.pushSubscriptions.list()).toEqual([
      { endpoint, p256dh: 'C'.repeat(87), auth: 'a'.repeat(22) },
    ]);
    expect(await b.pushSubscriptions.save(sub(endpoint, 'D'.repeat(87)))).toBe(false);
    expect(await b.pushSubscriptions.list()).toEqual([]);
    await b.pushSubscriptions.remove(endpoint);
    expect(await a.pushSubscriptions.list()).toHaveLength(1);
    await a.pushSubscriptions.remove(endpoint);
    expect(await a.pushSubscriptions.list()).toEqual([]);
  });

  it('xoá đăng ký sau năm lần gửi lỗi liên tiếp; gửi được thì đếm lại từ đầu', async () => {
    const { a } = await twoUsers();
    const endpoint = `https://fcm.googleapis.com/fcm/send/${crypto.randomUUID()}`;
    await a.pushSubscriptions.save(sub(endpoint));
    for (let i = 0; i < 4; i++) await a.pushSubscriptions.markFailed(endpoint);
    await a.pushSubscriptions.markSent(endpoint);
    for (let i = 0; i < 4; i++) await a.pushSubscriptions.markFailed(endpoint);
    expect(await a.pushSubscriptions.list()).toHaveLength(1);
    await a.pushSubscriptions.markFailed(endpoint);
    expect(await a.pushSubscriptions.list()).toEqual([]);
  });
});
