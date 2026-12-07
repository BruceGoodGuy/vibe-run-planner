import type { ApiError } from '@run-planner/contracts';
import type { Context } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';

/** Trả lỗi API dạng `{ error: { code, message } }` (ARCHITECTURE §6). */
export const apiError = (
  c: Context,
  status: ContentfulStatusCode,
  code: string,
  message: string,
): Response => c.json<ApiError>({ error: { code, message } }, status);
