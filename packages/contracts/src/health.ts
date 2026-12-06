import { z } from 'zod';

/** Phản hồi của `GET /api/health`. */
export const HealthResponseSchema = z.object({
  ok: z.literal(true),
  version: z.string().min(1),
});

export type HealthResponse = z.infer<typeof HealthResponseSchema>;
