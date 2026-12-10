import { describe, expect, it, vi } from 'vitest';
import { resendMailer } from './resend';

const config = { apiKey: 'test-only', from: 'mailer@example.test', to: 'penn@example.test' };

describe('Resend Mailer', () => {
  it('gửi email văn bản có nội dung cố định đến địa chỉ đã cấu hình', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ id: 'mail-1' }));
    expect(await resendMailer({ ...config, fetcher }).notifyRecovery()).toEqual({
      ok: true,
      value: undefined,
    });
    expect(fetcher).toHaveBeenCalledExactlyOnceWith(
      'https://api.resend.com/emails',
      expect.objectContaining({
        method: 'POST',
        redirect: 'manual',
        headers: { Authorization: 'Bearer test-only', 'Content-Type': 'application/json' },
      }),
    );
    const options = fetcher.mock.calls[0]?.[1];
    expect(options?.signal).toBeInstanceOf(AbortSignal);
    if (typeof options?.body !== 'string') throw new Error('Thiếu nội dung JSON');
    const body = JSON.parse(options.body) as unknown;
    expect(body).toEqual({
      from: config.from,
      to: [config.to],
      subject: 'Run Planner · Đã dùng mã khôi phục',
      text: expect.stringContaining('Một mã khôi phục của bạn vừa được dùng.') as unknown,
    });
  });

  it('giữ thông báo lỗi chung khi Resend từ chối, mất mạng hoặc trả dữ liệu sai', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('chi tiết của nhà cung cấp', { status: 403 }))
      .mockResolvedValueOnce(Response.json({}))
      .mockRejectedValueOnce(new Error('lỗi mạng'))
      // Không theo chuyển hướng (redirect: 'manual'): 3xx là lỗi.
      .mockResolvedValueOnce(new Response(null, { status: 302, headers: { Location: '/x' } }));
    const mailer = resendMailer({ ...config, fetcher });
    for (let i = 0; i < 4; i++) {
      expect(await mailer.notifyRecovery()).toEqual({ ok: false, error: 'email_failed' });
    }
  });
});
