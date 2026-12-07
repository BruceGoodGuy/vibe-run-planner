import type { ApiError } from '@run-planner/contracts';
import type { Context, Env, Input } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';

/** Trả lỗi API dạng `{ error: { code, message } }` (ARCHITECTURE §6). */
export const apiError = <E extends Env, P extends string, I extends Input>(
  c: Context<E, P, I>,
  status: ContentfulStatusCode,
  code: string,
  message: string,
): Response => c.json<ApiError>({ error: { code, message } }, status);
