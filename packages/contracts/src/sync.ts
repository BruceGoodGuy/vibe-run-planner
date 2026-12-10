import { z } from 'zod';
import { LocalDateSchema } from './local-date';

const syncTimestamp = z.iso.datetime({ precision: 3 });
const heartRate = z.number().int().positive().nullable();

export const SyncPageSchema = z.object({
  items: z.array(z.unknown()),
  nextCursor: z.string().min(1).nullable(),
});

export const SyncStatusSchema = z.object({
  source: z.literal('intervals_icu'),
  lastSyncedAt: syncTimestamp.nullable(),
});

export type SyncStatus = z.infer<typeof SyncStatusSchema>;

/** Giày, vòng và chỉ số phân tích do các luồng khác quản lý. */
export const SyncedActivitySchema = z.object({
  source: z.literal('garmin'),
  sourceActivityId: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/u),
  startAt: syncTimestamp,
  localDate: LocalDateSchema,
  sport: z.string().min(1),
  name: z.string().nullable(),
  durationS: z.number().nonnegative(),
  distanceM: z.number().nonnegative(),
  elevationGainM: z.number().nonnegative().nullable(),
  avgHr: heartRate,
  maxHr: heartRate,
  fitObjectKey: z.string().nullable(),
});

export const SourceActivitySchema = SyncedActivitySchema.omit({
  source: true,
  fitObjectKey: true,
}).extend({ hasOriginalFit: z.boolean() });

export const SyncedHealthDaySchema = z.object({
  localDate: LocalDateSchema,
  restingHr: heartRate,
  hrvMs: z.number().nonnegative().nullable(),
  sleepDurationS: z.number().nonnegative().nullable(),
  sleepScore: z.number().int().min(0).max(100).nullable(),
});

export type SourceActivity = z.infer<typeof SourceActivitySchema>;
export type SyncedActivity = z.infer<typeof SyncedActivitySchema>;
export type SyncedHealthDay = z.infer<typeof SyncedHealthDaySchema>;
