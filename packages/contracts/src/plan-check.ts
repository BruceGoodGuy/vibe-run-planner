import { z } from 'zod';
import { EvidenceLevelSchema } from './goal';
import { LocalDateSchema } from './local-date';

/** Bộ kiểm tra plan, spec §7 (T16). Domain trả mã và số; chuỗi tiếng Việt do giao diện dựng. */
export const RULE_CODES = [
  'V01',
  'V02',
  'V03',
  'V04',
  'V05',
  'V06',
  'V07',
  'V08',
  'V09',
  'V10',
  'V11',
  'V12',
  'V13',
  'V14',
  'V15',
] as const;
export const RuleCodeSchema = z.enum(RULE_CODES);
export type RuleCode = z.infer<typeof RuleCodeSchema>;

/** Nhóm dữ liệu bắt buộc theo các dòng của spec §1.1. T11 chốt nguồn và hạn dùng thật. */
export const RequiredDataCodeSchema = z.enum([
  'race',
  'race_forecast',
  'training_history',
  'benchmark',
  'heart_rate',
  'availability',
  'gym',
  'injury',
  'par_q',
]);
export type RequiredDataCode = z.infer<typeof RequiredDataCodeSchema>;

export const RequiredDataItemSchema = z.strictObject({
  code: RequiredDataCodeSchema,
  status: z.enum(['ok', 'missing', 'expired']),
});
export type RequiredDataItem = z.infer<typeof RequiredDataItemSchema>;

export const RuleSourceSchema = z.enum([
  'app-rule',
  'nielsen-2014',
  'stoggl-sperlich-2015',
  'friel-2009',
  'bosquet-2007',
  'wang-2023',
  'daniels-running-formula',
  'daniels-gilbert-1979',
]);
export type RuleSource = z.infer<typeof RuleSourceSchema>;

export const RuleViolationReasonSchema = z.enum([
  'REQUIRED_DATA_UNCHECKED',
  'DATA_MISSING',
  'DATA_EXPIRED',
  'BENCHMARK_TEST_MISSING',
  'EASY_ONLY_HAS_HARD',
  'BASELINE_MISMATCH',
  'TWO_WEEK_GROWTH',
  'EASY_TIME_LOW',
  'TOO_MANY_HARD',
  'HARD_TOO_CLOSE',
  'LEG_GYM_BEFORE_HARD',
  'LEG_GYM_BEFORE_RACE',
  'TAPER_LENGTH',
  'TAPER_VOLUME_LOW',
  'TAPER_VOLUME_HIGH',
  'OUTSIDE_AVAILABILITY',
  'OVER_MAX_DURATION',
  'PACE_MISMATCH',
  'HR_MISMATCH',
  'TARGET_WITHOUT_SOURCE',
  'PROGRESS_OVER_CAP',
  'ENGINE_VERSION_CHANGED',
  'NOT_REPRODUCIBLE',
  'THRESHOLD_OVER',
  'INTERVAL_OVER',
  'TRACE_INCOMPLETE',
]);
export type RuleViolationReason = z.infer<typeof RuleViolationReasonSchema>;

export const RuleUnitSchema = z.enum([
  'items',
  'ratio',
  'percent',
  'count',
  'hours',
  'days',
  'meters',
  'seconds',
  'version',
]);
export type RuleUnit = z.infer<typeof RuleUnitSchema>;

const bound = z.strictObject({ min: z.number().nullable(), max: z.number().nullable() });

export const RuleViolationSchema = z.strictObject({
  reason: RuleViolationReasonSchema,
  /** Chỉ số tuần trong plan, đếm từ 0. */
  weekIndex: z.int().nonnegative().nullable(),
  date: LocalDateSchema.nullable(),
  actual: z.number().nullable(),
  threshold: bound.nullable(),
  item: RequiredDataCodeSchema.optional(),
});
export type RuleViolation = z.infer<typeof RuleViolationSchema>;

export const RuleResultSchema = z.strictObject({
  code: RuleCodeSchema,
  status: z.enum(['pass', 'fail', 'not_applicable']),
  severity: z.enum(['block', 'warn']),
  evidence: EvidenceLevelSchema,
  sources: z.array(RuleSourceSchema).min(1),
  unit: RuleUnitSchema,
  /** Giá trị xấu nhất tìm được (null khi không có gì để đo). */
  actual: z.number().nullable(),
  threshold: bound,
  violations: z.array(RuleViolationSchema),
});
export type RuleResult = z.infer<typeof RuleResultSchema>;

export const PlanCheckSchema = z
  .strictObject({
    engineVersion: z.int().positive(),
    /** Đúng 15 kết quả theo thứ tự V01–V15. */
    results: z
      .array(RuleResultSchema)
      .length(RULE_CODES.length)
      .refine((results) => results.every((result, index) => result.code === RULE_CODES[index])),
    /** Mọi quy tắc Chặn đều không `fail`. */
    approvable: z.boolean(),
  })
  .refine(
    ({ results, approvable }) =>
      approvable ===
      results.every(({ severity, status }) => severity !== 'block' || status !== 'fail'),
  );
export type PlanCheck = z.infer<typeof PlanCheckSchema>;
