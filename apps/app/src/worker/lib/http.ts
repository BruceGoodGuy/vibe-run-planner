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
