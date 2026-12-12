import { z } from 'zod';
import { BenchmarkCandidateSchema } from './benchmark';
import { LocalDateSchema } from './local-date';
import { CrazyPlanInputSchema, CrazyPlanPreviewSchema } from './plan';
import { PlanCheckSchema } from './plan-check';

const { race, benchmarkChoice, longRunWeekday } = CrazyPlanInputSchema.shape;

/** Chỉ nhận lựa chọn của người dùng. Lịch rảnh, thể lực và ngày hiện tại đến từ Worker. */
export const CrazyPreviewRequestSchema = z.strictObject({
  race: race.pick({ date: true, distanceM: true }),
  benchmarkChoice: benchmarkChoice.optional(),
  longRunWeekday: longRunWeekday.optional(),
});
export type CrazyPreviewRequest = z.infer<typeof CrazyPreviewRequestSchema>;

const count = z.int().positive();
const limits = z.strictObject({
  crazyMinDays: count,
  standardMinDays: count,
  marathonMinLongRunKm: count,
});

export const CrazyPreviewResponseSchema = z.strictObject({
  plan: CrazyPlanPreviewSchema,
  check: PlanCheckSchema,
  revision: z
    .string()
    .regex(/^[a-f0-9]{64}$/)
    .optional(),
  setup: z.strictObject({
    today: LocalDateSchema,
    limits,
    longestRunKm: z.number().nonnegative(),
    benchmark: BenchmarkCandidateSchema.pick({
      date: true,
      distanceM: true,
      timeS: true,
      temperatureC: true,
    })
      .extend({ usable: z.boolean() })
      .nullable(),
    benchmarkChoice,
    availableWeekdays: z.array(longRunWeekday).min(1).max(7),
    longRunWeekday,
    testRules: z.strictObject({
      shortTestBelowKm: count,
      minSleepHours: count,
      legGymGapHours: count,
      maxTemperatureC: count,
      maxUsableTemperatureC: count,
      maxGainPer5kmM: count,
    }),
  }),
});
export type CrazyPreviewResponse = z.infer<typeof CrazyPreviewResponseSchema>;

export const CrazyTooLongSchema = z.strictObject({
  error: z.strictObject({ code: z.literal('CRAZY_TOO_LONG'), message: z.string() }),
  branch: z.literal('use_standard'),
  suggestion: z.literal('standard'),
  daysToRace: count,
  limits,
});
export type CrazyTooLong = z.infer<typeof CrazyTooLongSchema>;
