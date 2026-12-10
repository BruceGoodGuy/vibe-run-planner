import {
  err,
  ok,
  TurnstileSiteverifyResponseSchema,
  TurnstileVerificationSchema,
  type Result,
  type WorkerMode,
} from '@run-planner/contracts';

const SITEVERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

export function turnstileSiteverify(input: {
  secret: string;
  hostname: string;
  action: string;
  mode: WorkerMode;
  fetcher?: typeof fetch;
}) {
  const fetcher = input.fetcher ?? fetch;
  return {
    async verify(
      token: string,
      remoteIp?: string,
    ): Promise<Result<void, 'denied' | 'unavailable'>> {
      const request = TurnstileVerificationSchema.safeParse({ token, remoteIp });
      if (!request.success) return err('denied');
      try {
        const response = await fetcher(SITEVERIFY_URL, {
          method: 'POST',
          // Không theo chuyển hướng: 3xx có `ok` false nên coi là lỗi. Workers chỉ nhận
          // `follow`/`manual` khi chưa bật cờ fetch_redirect_error.
          redirect: 'manual',
          signal: AbortSignal.timeout(5_000),
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            secret: input.secret,
            response: request.data.token,
            remoteip: request.data.remoteIp,
          }),
        });
        if (!response.ok) return err('unavailable');
        const parsed = TurnstileSiteverifyResponseSchema.safeParse(await response.json());
        if (!parsed.success) return err('unavailable');
        const { success, hostname, action } = parsed.data;
        if (!success) return err('denied');
        // Siteverify dùng hostname này và không trả action khi xác minh bằng khóa test.
        if (input.mode === 'test') {
          return hostname === 'example.com' && action === undefined ? ok(undefined) : err('denied');
        }
        return hostname === input.hostname && action === input.action
          ? ok(undefined)
          : err('denied');
      } catch {
        return err('unavailable');
      }
    },
  };
}
