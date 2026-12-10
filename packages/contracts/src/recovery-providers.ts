import { z } from 'zod';

/** IP từ header `CF-Connecting-IP` (Cloudflare đặt). */
export const Ipv4Schema = z.ipv4();
export const Ipv6Schema = z.ipv6();

export const TurnstileTokenSchema = z.string().min(1).max(2048);

export const TurnstileVerificationSchema = z.object({
  token: TurnstileTokenSchema,
  remoteIp: z.union([Ipv4Schema, Ipv6Schema]).optional(),
});

export const TurnstileSiteverifyResponseSchema = z.object({
  success: z.boolean(),
  hostname: z.string().optional(),
  action: z.string().optional(),
});

export const ResendSendResponseSchema = z.object({ id: z.string().min(1) });
