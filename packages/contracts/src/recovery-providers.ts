import { z } from 'zod';

export const TurnstileSiteverifyResponseSchema = z.object({
  success: z.boolean(),
  hostname: z.string().optional(),
  action: z.string().optional(),
});

export const ResendSendResponseSchema = z.object({ id: z.string().min(1) });
