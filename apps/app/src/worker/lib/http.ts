import type { Context, Env, Input } from 'hono';

/**
 * Trả bản sao response có thêm header. Response lấy từ `fetch`/ASSETS có header bất biến
 * nên không sửa trực tiếp được.
 */
export function withHeaders(res: Response, headers: Readonly<Record<string, string>>): Response {
  const copy = new Response(res.body, res);
  for (const [name, value] of Object.entries(headers)) copy.headers.set(name, value);
  return copy;
}

/** `/api` và mọi thứ dưới `/api/` (cùng phạm vi với `app.use('/api/*')` của Hono). */
export const isApiPath = (path: string): boolean => path === '/api' || path.startsWith('/api/');

/**
 * Thay response hiện tại bằng bản có thêm header. Phải gán `undefined` trước: setter `c.res`
 * của Hono 4 sao chép mọi header của response CŨ lên response mới, sẽ ghi đè header vừa đặt.
 */
export function setResponseHeaders<E extends Env, P extends string, I extends Input>(
  c: Context<E, P, I>,
  headers: Readonly<Record<string, string>>,
): void {
  const res = withHeaders(c.res, headers);
  c.res = undefined;
  c.res = res;
}
