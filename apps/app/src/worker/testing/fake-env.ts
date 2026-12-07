// Chỉ dùng trong test: env giả để gọi app Hono bằng `app.request(path, init, env)` mà không
// phụ thuộc wrangler.jsonc hay .dev.vars trên máy.

export interface FakeRateLimit extends RateLimit {
  readonly keys: string[];
}

export function fakeRateLimit(success = true): FakeRateLimit {
  const keys: string[] = [];
  return {
    keys,
    limit: ({ key }) => {
      keys.push(key);
      return Promise.resolve({ success });
    },
  };
}

export const ASSET_BODY = '<!doctype html><title>Run Planner</title>';

/** ASSETS giả trả trang SPA. Header bất biến của ASSETS thật được e2e trên bản build kiểm. */
export const fakeAssets = {
  fetch: () =>
    Promise.resolve(new Response(ASSET_BODY, { headers: { 'Content-Type': 'text/html' } })),
} as unknown as Fetcher;

export function fakeEnv(overrides: Record<string, unknown> = {}): Env {
  return {
    ENV: 'production',
    RATE_LIMIT_API: fakeRateLimit(),
    RATE_LIMIT_AUTH: fakeRateLimit(),
    ASSETS: fakeAssets,
    ...overrides,
  } as unknown as Env;
}

export const ORIGIN = 'https://run-planner.test';
export const url = (path: string): string => `${ORIGIN}${path}`;
