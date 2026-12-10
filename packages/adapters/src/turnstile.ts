import { err, ok, TurnstileSiteverifyResponseSchema, type Result } from '@run-planner/contracts';

const SITEVERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

export function turnstileSiteverify(input: {
  secret: string;
  hostname: string;
  action: string;
  fetcher?: typeof fetch;
}) {
  const fetcher = input.fetcher ?? fetch;
  return {
    async verify(token: string): Promise<Result<void, 'denied' | 'unavailable'>> {
      try {
        const response = await fetcher(SITEVERIFY_URL, {
          method: 'POST',
          redirect: 'error',
          signal: AbortSignal.timeout(5_000),
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ secret: input.secret, response: token }),
        });
        if (!response.ok) return err('unavailable');
        const parsed = TurnstileSiteverifyResponseSchema.safeParse(await response.json());
        if (!parsed.success) return err('unavailable');
        const { success, hostname, action } = parsed.data;
        return success && hostname === input.hostname && action === input.action
          ? ok(undefined)
          : err('denied');
      } catch {
        return err('unavailable');
      }
    },
  };
}
