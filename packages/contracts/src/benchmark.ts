import { z } from 'zod';
import { LocalDateSchema } from './local-date';

/**
 * Buổi race/test xét làm mốc (spec §1.1, §2.2). Miền giá trị khớp `assertValidCandidate` ở domain:
 * domain throw khi nhận số hỏng, nên mọi dữ liệu từ ngoài phải qua schema này trước.
 * Các khoảng là giới hạn kiểm dữ liệu (chặn số vô lý), không phải ngưỡng khoa học.
 */
export const BenchmarkCandidateSchema = z.strictObject({
  date: LocalDateSchema,
  distanceM: z.number().positive().max(1_000_000),
  timeS: z
    .number()
    .positive()
    .max(7 * 24 * 3600),
  rpe: z.number().min(0).max(10).optional(),
  /** Chỉ gắn sau khi đối chiếu xác nhận của Penn với activity đã lưu (T11). */
  effortConfirmedByPenn: z.literal(true).optional(),
  secondHalfAvgHr: z.number().min(1).max(300).optional(),
  measuredHrMax: z.number().min(1).max(300).optional(),
  temperatureC: z.number().min(-60).max(60).optional(),
  elevationGainM: z.number().min(0).max(100_000).optional(),
  gpsStable: z.boolean().optional(),
  distanceCertified: z.boolean().optional(),
  sleepHoursNightBefore: z.number().min(0).max(24).optional(),
  legGymWithin48h: z.boolean().optional(),
});

export const PerformanceSchema = BenchmarkCandidateSchema.pick({ distanceM: true, timeS: true });

export type BenchmarkCandidateDto = z.infer<typeof BenchmarkCandidateSchema>;

/** Mã cờ của mốc (spec §2.2). Domain dùng chính kiểu này, nên thêm mã ở một chỗ là đủ. */
export const BenchmarkFlagCodeSchema = z.enum([
  'IN_FUTURE',
  'STALE',
  'TOO_SHORT',
  'NOT_MAX_EFFORT',
  'HILLY',
  'GPS_UNRELIABLE',
  'HOT',
  'TOO_HOT',
  'TEMPERATURE_UNKNOWN',
  'SHORT_SLEEP',
  'LEG_GYM_48H',
]);

export type BenchmarkFlagCode = z.infer<typeof BenchmarkFlagCodeSchema>;

export const BenchmarkFlagSchema = z.strictObject({
  code: BenchmarkFlagCodeSchema,
  severity: z.enum(['block', 'warn']),
  actual: z.union([z.number(), z.boolean(), z.string(), z.null()]),
  threshold: z.union([z.number(), z.string(), z.null()]),
});
