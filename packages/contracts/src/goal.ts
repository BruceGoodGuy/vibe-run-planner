import { z } from 'zod';
import { LocalDateSchema } from './local-date';

/**
 * Buổi race/test xét làm mốc (spec §1.1, §2.2). Miền giá trị khớp `assertValidCandidate` ở domain:
 * domain throw khi nhận số hỏng, nên mọi dữ liệu từ ngoài phải qua schema này trước.
 */
export const BenchmarkCandidateSchema = z.strictObject({
  date: LocalDateSchema,
  distanceM: z.number().positive().max(1_000_000),
  timeS: z
    .number()
    .positive()
    .max(7 * 24 * 3600),
  rpe: z.number().min(0).max(10).optional(),
  secondHalfAvgHr: z.number().min(1).max(300).optional(),
  measuredHrMax: z.number().min(1).max(300).optional(),
  temperatureC: z.number().min(-60).max(60).optional(),
  elevationGainM: z.number().min(0).max(100_000).optional(),
  gpsStable: z.boolean().optional(),
  distanceCertified: z.boolean().optional(),
  sleepHoursNightBefore: z.number().min(0).max(24).optional(),
  legGymWithin48h: z.boolean().optional(),
});

export type BenchmarkCandidateDto = z.infer<typeof BenchmarkCandidateSchema>;

/** Đầu vào đặt mục tiêu ba mức (spec §3, T13). */
export const GoalInputSchema = z.strictObject({
  benchmark: BenchmarkCandidateSchema,
  race: z.strictObject({
    distanceM: z.number().positive().max(1_000_000),
    date: LocalDateSchema,
    forecastTemperatureC: z.number().min(-60).max(60).optional(),
  }),
  mode: z.enum(['crazy', 'standard']),
  training4w: z
    .strictObject({
      avgWeeklyKm: z.number().min(0).max(1000).optional(),
      longestRunKm: z.number().min(0).max(500).optional(),
    })
    .optional(),
});

export type GoalInputDto = z.infer<typeof GoalInputSchema>;

const EvidenceLevelSchema = z.enum(['research', 'debated', 'app_rule']);

const GoalConditionSchema = z.discriminatedUnion('code', [
  z.strictObject({ code: z.literal('COMPLETE_KEY_SESSIONS') }),
  z.strictObject({ code: z.literal('COMPLETE_LONG_RUN') }),
  z.strictObject({ code: z.literal('RACE_TEMPERATURE_AT_MOST'), maxC: z.number() }),
  z.strictObject({ code: z.literal('HEALTHY_TAPER') }),
]);

const GoalLevelSchema = z.strictObject({
  tier: z.enum(['safe', 'target', 'ambitious']),
  timeS: z.int().positive(),
  paceSPerKm: z.int().positive(),
  conditions: z.array(GoalConditionSchema),
});

/** Kết quả đặt mục tiêu gửi cho client (T15). Domain test parse output thật qua schema này. */
export const GoalBreakdownSchema = z.strictObject({
  engineVersion: z.int().positive(),
  raceDistanceM: z.number().positive(),
  daysToRace: z.int().positive(),
  steps: z.array(
    z.strictObject({
      code: z.enum([
        'CONVERSION_RIEGEL',
        'CONVERSION_MARATHON_MODEL',
        'ENDURANCE_NOT_APPLIED',
        'HEAT_NOT_APPLIED',
        'PROGRESS',
      ]),
      deltaS: z.int(),
      inputs: z.record(z.string(), z.union([z.number(), z.string(), z.null()])),
      source: z.enum(['riegel-1981', 'vickers-vertosick-2016', 'app-rule']),
      evidence: EvidenceLevelSchema,
    }),
  ),
  targetTimeS: z.int().positive(),
  levels: z.tuple([GoalLevelSchema, GoalLevelSchema, GoalLevelSchema]),
  benchmarkFlags: z.array(
    z.strictObject({
      code: z.string(),
      severity: z.enum(['block', 'warn']),
      actual: z.union([z.number(), z.boolean(), z.string(), z.null()]),
      threshold: z.union([z.number(), z.string(), z.null()]),
    }),
  ),
  notes: z.array(
    z.enum([
      'RACE_FORECAST_HOT',
      'RACE_FORECAST_UNKNOWN',
      'PROGRESS_RULE_PENDING',
      'LONG_RUN_SHORT',
      'TRAINING_HISTORY_UNKNOWN',
    ]),
  ),
});

export type GoalBreakdownDto = z.infer<typeof GoalBreakdownSchema>;
