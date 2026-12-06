import { z } from 'zod';

/** Dạng lỗi chung của mọi route API (ARCHITECTURE §6). Không chứa stack hay chi tiết nội bộ. */
export const ApiErrorSchema = z.object({
  error: z.object({
    code: z.string().min(1),
    message: z.string(),
  }),
});

export type ApiError = z.infer<typeof ApiErrorSchema>;
