import { describe, expect, it, vi } from 'vitest';
import { turnstileSiteverify } from './turnstile';

const config = { secret: 'test-only', hostname: 'app.test', action: 'recovery' };

describe('Turnstile Siteverify', () => {
  it('xác minh token trên server và so cả hostname lẫn action', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        Response.json({ success: true, hostname: 'app.test', action: 'recovery' }),
      );
    expect(await turnstileSiteverify({ ...config, fetcher }).verify('widget-token')).toEqual({
      ok: true,
      value: undefined,
    });
    expect(fetcher).toHaveBeenCalledExactlyOnceWith(
      'https://challenges.cloudflare.com/turnstile/v0/siteverify',
      expect.objectContaining({
        method: 'POST',
        redirect: 'error',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ secret: 'test-only', response: 'widget-token' }),
      }),
    );
    expect(fetcher.mock.calls[0]?.[1]?.signal).toBeInstanceOf(AbortSignal);
  });

  it.each([
    { success: false, 'error-codes': ['timeout-or-duplicate'] },
    { success: true, hostname: 'other.test', action: 'recovery' },
    { success: true, hostname: 'app.test', action: 'other' },
    { success: true },
  ])('từ chối kết quả không khớp: %j', async (body) => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json(body));
    expect(await turnstileSiteverify({ ...config, fetcher }).verify('widget-token')).toEqual({
      ok: false,
      error: 'denied',
    });
  });

  it('báo lỗi chung khi dịch vụ gặp lỗi hoặc trả dữ liệu sai', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(Response.json({ success: 'true' }))
      .mockRejectedValueOnce(new Error('lỗi mạng'));
    const adapter = turnstileSiteverify({ ...config, fetcher });
    for (let i = 0; i < 3; i++) {
      expect(await adapter.verify('widget-token')).toEqual({ ok: false, error: 'unavailable' });
    }
  });
});
