import { z } from 'zod';

export const TurnstileTokenSchema = z.string().min(1).max(2048);

export const TurnstileVerificationSchema = z.object({
  token: TurnstileTokenSchema,
  remoteIp: z.union([z.ipv4(), z.ipv6()]).optional(),
});

export const TurnstileSiteverifyResponseSchema = z.object({
  success: z.boolean(),
  hostname: z.string().optional(),
  action: z.string().optional(),
});

export const ResendSendResponseSchema = z.object({ id: z.string().min(1) });
