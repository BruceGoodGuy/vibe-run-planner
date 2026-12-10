import { z } from 'zod';
import { BenchmarkCandidateSchema } from './benchmark';
import { GOAL_INPUT_LIMITS, GoalInputSchema } from './goal';
import { LocalDateSchema } from './local-date';

const { avgWeeklyKm, longestRunKm: longestRun } = GOAL_INPUT_LIMITS;
const race = GoalInputSchema.shape.race;

const availability = z
  .array(
    z.strictObject({
      /** Thứ Hai = 1, Chủ nhật = 7. */
      weekday: z.int().min(1).max(7),
      maxMinutes: z
        .int()
        .positive()
        .max(24 * 60),
    }),
  )
  .max(7)
  .refine((days) => new Set(days.map((d) => d.weekday)).size === days.length)
  .transform((days) => days.sort((a, b) => a.weekday - b.weekday));

/** Đầu vào cho phần chuẩn bị T14. Profile và cổng đủ dữ liệu V01 thuộc T11/T16. */
export const PlanPreparationInputSchema = z.strictObject({
  race: race.extend({ forecastTemperatureC: race.shape.forecastTemperatureC.unwrap() }),
  benchmark: BenchmarkCandidateSchema.nullable(),
  /** 12 tuần lịch đã hoàn tất, từ cũ tới mới. */
  weeklyKm: z.array(z.number().min(avgWeeklyKm.min).max(avgWeeklyKm.max)).length(12),
  longestRunKm: z.number().min(longestRun.min).max(longestRun.max),
  availability,
  heartRate: z
    .strictObject({
      measuredHrMax: z.int().min(100).max(230).optional(),
      lthr: z.int().min(80).max(220).optional(),
    })
    .refine(({ measuredHrMax, lthr }) => measuredHrMax !== undefined || lthr !== undefined),
  parQPositive: z.boolean(),
});

export const PlanPreparationSnapshotSchema = PlanPreparationInputSchema.extend({
  today: LocalDateSchema,
});

export type PlanPreparationSnapshot = z.infer<typeof PlanPreparationSnapshotSchema>;
