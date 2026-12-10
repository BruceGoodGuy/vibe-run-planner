import { err, ok, ResendSendResponseSchema, type Result } from '@run-planner/contracts';

const RESEND_URL = 'https://api.resend.com/emails';

export function resendMailer(input: {
  apiKey: string;
  from: string;
  to: string;
  fetcher?: typeof fetch;
}) {
  const fetcher = input.fetcher ?? fetch;
  return {
    async notifyRecovery(): Promise<Result<void, 'email_failed'>> {
      try {
        const response = await fetcher(RESEND_URL, {
          method: 'POST',
          // Không theo chuyển hướng: 3xx có `ok` false nên coi là lỗi. Workers chỉ nhận
          // `follow`/`manual` khi chưa bật cờ fetch_redirect_error.
          redirect: 'manual',
          signal: AbortSignal.timeout(5_000),
          headers: {
            Authorization: `Bearer ${input.apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from: input.from,
            to: [input.to],
            subject: 'Run Planner · Đã dùng mã khôi phục',
            text: 'Một mã khôi phục của bạn vừa được dùng. Nếu bạn không thực hiện thao tác này, hãy kiểm tra phiên đăng nhập và các passkey trong Cài đặt của Run Planner.',
          }),
        });
        if (!response.ok) return err('email_failed');
        return ResendSendResponseSchema.safeParse(await response.json()).success
          ? ok(undefined)
          : err('email_failed');
      } catch {
        return err('email_failed');
      }
    },
  };
}
