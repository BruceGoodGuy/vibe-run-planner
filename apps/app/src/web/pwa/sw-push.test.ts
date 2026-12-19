import { describe, expect, it } from 'vitest';
import { FALLBACK_NOTICE, fetchNotice, noticeUrl, parseNotice } from './sw-push';

const origin = 'https://run-planner.test';

describe('thông báo trong service worker (T30)', () => {
  it('nhận nội dung hợp lệ, cắt độ dài, chỉ mở đường dẫn trong app', () => {
    expect(parseNotice({ title: 'Hôm nay: Chạy nhẹ', body: 'x', url: '/plans', badge: 2 })).toEqual(
      { title: 'Hôm nay: Chạy nhẹ', body: 'x', url: '/plans', badge: 2 },
    );
    expect(parseNotice({ title: 'T', body: '', url: '//evil.test', badge: -1 })).toEqual({
      title: 'T',
      body: '',
      url: '/',
      badge: null,
    });
    expect(parseNotice({ title: '', body: 'x' })).toBe(FALLBACK_NOTICE);
    expect(parseNotice(null)).toBe(FALLBACK_NOTICE);
    expect(noticeUrl({ url: 'https://evil.test/' }, origin)).toBe(`${origin}/`);
    expect(noticeUrl({ url: '/activities/a/checkin' }, origin)).toBe(
      `${origin}/activities/a/checkin`,
    );
  });

  it('lỗi mạng hoặc hết phiên vẫn có nội dung chung để hiện', async () => {
    expect(await fetchNotice(() => Promise.reject(new Error('offline')), origin)).toBe(
      FALLBACK_NOTICE,
    );
    expect(
      await fetchNotice(() => Promise.resolve(new Response('{}', { status: 401 })), origin),
    ).toBe(FALLBACK_NOTICE);
    const seen: Request[] = [];
    const notice = await fetchNotice((request) => {
      seen.push(request);
      return Promise.resolve(Response.json({ title: 'A', body: 'B', url: '/', badge: 0 }));
    }, origin);
    expect(notice.title).toBe('A');
    expect(seen[0]?.url).toBe(`${origin}/api/push/message`);
  });
});
