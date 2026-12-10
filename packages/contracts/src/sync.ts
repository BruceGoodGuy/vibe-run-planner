import { z } from 'zod';
import type { HealthDailyRecord, NewActivity } from './stored';

export const SyncStatusSchema = z.object({
  source: z.literal('intervals_icu'),
  lastSyncedAt: z.iso.datetime({ precision: 3 }).nullable(),
});

export type SyncStatus = z.infer<typeof SyncStatusSchema>;

/** Hoạt động đã chuẩn hoá. Giày, vòng và chỉ số phân tích do các luồng khác quản lý. */
export type SyncedActivity = Omit<NewActivity, 'shoeId' | 'laps' | 'metrics' | 'metricsVersion'>;

export type SyncedHealthDay = Omit<HealthDailyRecord, 'updatedAt' | 'source'>;
