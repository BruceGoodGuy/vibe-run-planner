import { describe, expect, it, vi } from 'vitest';
import { turnstileSiteverify } from './turnstile';

const config = {
  secret: 'test-only',
  hostname: 'app.test',
  action: 'recovery',
  mode: 'production',
} as const;

describe('Turnstile Siteverify', () => {
  it('xác minh token trên server và so cả hostname lẫn action', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        Response.json({ success: true, hostname: 'app.test', action: 'recovery' }),
      );
    expect(
      await turnstileSiteverify({ ...config, fetcher }).verify('widget-token', '2001:db8::1'),
    ).toEqual({
      ok: true,
      value: undefined,
    });
    expect(fetcher).toHaveBeenCalledExactlyOnceWith(
      'https://challenges.cloudflare.com/turnstile/v0/siteverify',
      expect.objectContaining({
        method: 'POST',
        redirect: 'manual',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          secret: 'test-only',
          response: 'widget-token',
          remoteip: '2001:db8::1',
        }),
      }),
    );
    expect(fetcher.mock.calls[0]?.[1]?.signal).toBeInstanceOf(AbortSignal);
  });

  it.each([
    { success: false, 'error-codes': ['timeout-or-duplicate'] },
    { success: true, hostname: 'other.test', action: 'recovery' },
    { success: true, hostname: 'app.test', action: 'other' },
    { success: true, hostname: 'example.com' },
    { success: true },
  ])('từ chối kết quả không khớp: %j', async (body) => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json(body));
    expect(await turnstileSiteverify({ ...config, fetcher }).verify('widget-token')).toEqual({
      ok: false,
      error: 'denied',
    });
  });

  it('chỉ chấp nhận phản hồi mẫu của khóa test khi chạy ở chế độ test', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ success: true, hostname: 'example.com' }))
      .mockResolvedValueOnce(Response.json({ success: true }))
      .mockResolvedValueOnce(Response.json({ success: false, hostname: 'example.com' }));
    const adapter = turnstileSiteverify({ ...config, mode: 'test', fetcher });
    expect(await adapter.verify('widget-token')).toEqual({ ok: true, value: undefined });
    for (let i = 0; i < 2; i++) {
      expect(await adapter.verify('widget-token')).toEqual({ ok: false, error: 'denied' });
    }
    expect(fetcher.mock.calls[0]?.[1]?.body).toBe(
      JSON.stringify({ secret: 'test-only', response: 'widget-token' }),
    );
  });

  it.each([
    ['', undefined],
    ['a'.repeat(2049), undefined],
    ['widget-token', 'invalid-ip'],
  ])('từ chối đầu vào không hợp lệ trước khi gọi Siteverify', async (token, remoteIp) => {
    const fetcher = vi.fn<typeof fetch>();
    expect(await turnstileSiteverify({ ...config, fetcher }).verify(token, remoteIp)).toEqual({
      ok: false,
      error: 'denied',
    });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('báo lỗi chung khi dịch vụ gặp lỗi hoặc trả dữ liệu sai', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(Response.json({ success: 'true' }))
      .mockRejectedValueOnce(new Error('lỗi mạng'))
      // Không theo chuyển hướng (redirect: 'manual'): 3xx là lỗi.
      .mockResolvedValueOnce(new Response(null, { status: 302, headers: { Location: '/x' } }));
    const adapter = turnstileSiteverify({ ...config, fetcher });
    for (let i = 0; i < 4; i++) {
      expect(await adapter.verify('widget-token')).toEqual({ ok: false, error: 'unavailable' });
    }
  });
});
