import { z } from 'zod';
import { BenchmarkCandidateSchema } from './benchmark';
import { GOAL_INPUT_LIMITS, GoalInputSchema } from './goal';
import { LocalDateSchema } from './local-date';

const { avgWeeklyKm, longestRunKm: longestRun } = GOAL_INPUT_LIMITS;
const race = GoalInputSchema.shape.race;
const weekday = z.int().min(1).max(7);
const gymWeekdays = z
  .array(weekday)
  .max(7)
  .refine((days) => new Set(days).size === days.length)
  .transform((days) => days.sort((a, b) => a - b));

const availability = z
  .array(
    z.strictObject({
      /** Thứ Hai = 1, Chủ nhật = 7. */
      weekday,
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
  race,
  benchmark: BenchmarkCandidateSchema.nullable(),
  /** 12 tuần lịch đã hoàn tất, từ cũ tới mới. */
  weeklyKm: z.array(z.number().min(avgWeeklyKm.min).max(avgWeeklyKm.max)).length(12),
  longestRunKm: z.number().min(longestRun.min).max(longestRun.max),
  availability,
  longRunWeekday: weekday,
  legGymWeekdays: gymWeekdays,
  upperGymWeekdays: gymWeekdays,
  heartRate: z.strictObject({
    measuredHrMax: z.int().min(100).max(230).optional(),
    lthr: z.int().min(80).max(220).optional(),
  }),
  parQPositive: z.boolean(),
});

export const PlanPreparationSnapshotSchema = PlanPreparationInputSchema.extend({
  today: LocalDateSchema,
});

export type PlanPreparationInput = z.input<typeof PlanPreparationInputSchema>;
export type PlanPreparationSnapshot = z.infer<typeof PlanPreparationSnapshotSchema>;
