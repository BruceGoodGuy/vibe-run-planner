import { z } from 'zod';
import { BenchmarkCandidateSchema, PerformanceSchema } from './benchmark';
import { GoalInputSchema } from './goal';
import { LocalDateSchema } from './local-date';
import { RequiredDataItemSchema } from './plan-check';
import { PlanPreparationInputSchema } from './plan';

const {
  availability,
  longRunWeekday,
  legGymWeekdays,
  upperGymWeekdays,
  weeklyKm,
  longestRunKm,
  heartRate,
} = PlanPreparationInputSchema.shape;
const { rpe, elevationGainM, temperatureC } = BenchmarkCandidateSchema.shape;
const id = z.string().trim().min(1).max(128);
const startTime = z.iso.time({ precision: -1 });
const instant = z.iso.datetime();
const observationDate = z.union([LocalDateSchema, instant]);
const painScore = z.number().min(0).max(10);
const painLocations = z.preprocess(
  (locations, context) => {
    if (locations && typeof locations === 'object' && Object.keys(locations).length > 20) {
      context.addIssue({ code: 'custom', message: 'Tối đa 20 vị trí đau.' });
      return z.NEVER;
    }
    return locations;
  },
  z.record(z.string().trim().min(1).max(80), painScore),
);

export const ProfileSourceSchema = z.enum([
  'penn',
  'garmin',
  'garmin_checkin',
  'penn_confirmed',
  'weather_forecast',
  'climate_average',
]);

/** Mô tả nhanh độ dốc đường đua khi không biết số mét (T60). Chỉ để hiển thị, engine không dùng. */
export const RaceCourseSchema = z.enum(['flat', 'hilly', 'unknown']);
export type RaceCourse = z.infer<typeof RaceCourseSchema>;

export const ProfileRaceSchema = GoalInputSchema.shape.race
  .omit({ forecastTemperatureC: true })
  .extend({
    startTime,
    /** Không bắt buộc (T60): người dùng thường không biết tổng leo dốc của đường đua. */
    elevationGainM: elevationGainM.unwrap().optional(),
    course: RaceCourseSchema.optional(),
    confirmedOn: LocalDateSchema,
  });

export const ProfileAvailabilitySchema = z
  .strictObject({
    days: availability,
    longRunWeekday,
    confirmedOn: LocalDateSchema,
  })
  .refine(({ days, longRunWeekday }) => days.some(({ weekday }) => weekday === longRunWeekday), {
    path: ['longRunWeekday'],
  });

export const ProfileGymSchema = z.strictObject({
  legWeekdays: legGymWeekdays,
  upperWeekdays: upperGymWeekdays,
  confirmedOn: LocalDateSchema,
  source: z.enum(['penn', 'garmin']),
});

const attemptConfirmation = {
  attemptId: id,
  confirmedOn: LocalDateSchema,
};

export const ProfilePainSchema = z.strictObject({
  ...attemptConfirmation,
  /** Bảng rỗng là Penn xác nhận không đau. */
  locations: painLocations,
});

export const ProfileInjuriesSchema = z.strictObject({
  ...attemptConfirmation,
  /** Danh sách Penn xác nhận cho sáu tháng gần đây. Có thể rỗng. */
  entries: z
    .array(z.strictObject({ date: LocalDateSchema, location: z.string().trim().min(1).max(80) }))
    .max(20),
});

export const ProfileParQSchema = z.strictObject({
  version: z.literal('2023'),
  confirmedOn: LocalDateSchema,
  /** Bảy câu chung theo thứ tự biểu mẫu PAR-Q+ 2023; true ứng với Có. */
  answers: z
    .tuple([
      z.boolean(),
      z.boolean(),
      z.boolean(),
      z.boolean(),
      z.boolean(),
      z.boolean(),
      z.boolean(),
    ])
    .readonly(),
});

export const ProfileHrMaxMeasurementSchema = z.strictObject({
  activityId: id,
  measuredOn: LocalDateSchema,
  bpm: heartRate.shape.measuredHrMax.unwrap(),
  rpe,
});

export const ProfileLthrMeasurementSchema = z.strictObject({
  measuredOn: LocalDateSchema,
  bpm: heartRate.shape.lthr.unwrap(),
});

export const ProfileEffortConfirmationSchema = z.strictObject({
  activityId: id,
  confirmedOn: LocalDateSchema,
});

/** Lịch sử tập tự khai (T59): con số hiện tại, app dùng cho cả 12 tuần. */
export const SelfHistorySchema = z.strictObject({
  weeklyKm: z.number().min(0).max(250),
  weeklyRunCount: z.int().min(0).max(14),
  longestRunKm: z.number().min(0).max(100),
});
/**
 * Thành tích gần đây tự khai ở cự ly chuẩn VDOT (T59, spec §1.3). Hai câu có/không hỏi lại điều
 * kiện mục 2.2; có câu "không" thì xử lý như chưa có mốc.
 */
export const SelfResultSchema = z.strictObject({
  date: LocalDateSchema,
  distanceM: z.union([
    z.literal(3000),
    z.literal(5000),
    z.literal(10000),
    z.literal(15000),
    z.literal(21097.5),
    z.literal(42195),
  ]),
  timeS: z
    .int()
    .min(360)
    .max(8 * 3600),
  allOut: z.boolean(),
  flat: z.boolean(),
});

export const ProfileFactsSchema = z.strictObject({
  attemptId: id,
  race: ProfileRaceSchema.optional(),
  history: z
    .strictObject({
      syncedAt: instant,
      weeklyKm: weeklyKm.optional(),
      weeklyRunCount: z.array(z.int().nonnegative()).length(12).optional(),
      longestRunKm: longestRunKm.optional(),
    })
    .optional(),
  benchmark: z
    .strictObject({
      activityId: id,
      candidate: BenchmarkCandidateSchema.omit({ effortConfirmedByPenn: true }),
    })
    .optional(),
  hrMaxMeasurements: z.array(ProfileHrMaxMeasurementSchema).optional(),
  lthr: ProfileLthrMeasurementSchema.optional(),
  restingHr: z
    .strictObject({ measuredOn: LocalDateSchema, bpm: z.int().min(1).max(300) })
    .optional(),
  effortConfirmations: z.array(ProfileEffortConfirmationSchema).optional(),
  availability: ProfileAvailabilitySchema.optional(),
  gym: ProfileGymSchema.optional(),
  pain: ProfilePainSchema.optional(),
  injuries: ProfileInjuriesSchema.optional(),
  parQ: ProfileParQSchema.optional(),
  raceTemperature: z
    .strictObject({
      raceDate: LocalDateSchema,
      startTime,
      temperatureC: temperatureC.unwrap(),
      observedAt: instant,
      source: z.enum(['weather_forecast', 'climate_average']),
    })
    .optional(),
  nightHrv: z
    .strictObject({ measuredOn: LocalDateSchema, nights: z.int().nonnegative() })
    .optional(),
  sleep: z
    .strictObject({
      measuredOn: LocalDateSchema,
      durationS: z.int().nonnegative(),
      score: z.number().min(0).max(100),
    })
    .optional(),
  runCheckin: z
    .strictObject({
      measuredOn: LocalDateSchema,
      rpe: rpe.unwrap(),
      pain: painLocations,
      legs: z.string().trim().min(1).max(80),
    })
    .optional(),
  shoeDistance: z
    .strictObject({ measuredOn: LocalDateSchema, km: z.number().nonnegative() })
    .optional(),
  personalBest: z
    .strictObject({ measuredOn: LocalDateSchema, performance: PerformanceSchema })
    .optional(),
  /** Chế độ lập plan (T59). Chưa chọn thì là Nâng cao. */
  planMode: z
    .strictObject({ mode: z.enum(['basic', 'advanced']), confirmedOn: LocalDateSchema })
    .optional(),
  /** Lịch sử tập tự khai cho chế độ Cơ bản (T59): dùng khi chưa có lịch sử Garmin. */
  selfHistory: SelfHistorySchema.extend({ confirmedOn: LocalDateSchema }).optional(),
  /** Thành tích gần đây tự khai (T59, chế độ Cơ bản). */
  selfResult: SelfResultSchema.extend({ confirmedOn: LocalDateSchema }).optional(),
});

export type ProfileFacts = z.infer<typeof ProfileFactsSchema>;

/** Các khoá hồ sơ có giá trị JSON riêng. Lịch sử và số đo Garmin được đọc từ bảng nguồn. */
export const PlanProfileItemsSchema = ProfileFactsSchema.pick({
  race: true,
  benchmark: true,
  lthr: true,
  availability: true,
  gym: true,
  pain: true,
  injuries: true,
  parQ: true,
  raceTemperature: true,
  shoeDistance: true,
  personalBest: true,
  planMode: true,
  selfHistory: true,
  selfResult: true,
});
export type PlanProfileItems = z.infer<typeof PlanProfileItemsSchema>;
export type ProfileEffortConfirmation = z.infer<typeof ProfileEffortConfirmationSchema>;

export const ProfileAttemptIdSchema = z.uuid({ version: 'v4' });
export const ProfilePatchSchema = z
  .strictObject({
    race: ProfileRaceSchema.omit({ confirmedOn: true }).optional(),
    availability: z
      .strictObject({ days: availability, longRunWeekday })
      .refine(
        ({ days, longRunWeekday }) => days.some(({ weekday }) => weekday === longRunWeekday),
        {
          path: ['longRunWeekday'],
        },
      )
      .optional(),
    gym: ProfileGymSchema.omit({ confirmedOn: true, source: true }).optional(),
    pain: ProfilePainSchema.omit({ confirmedOn: true, attemptId: true }).optional(),
    injuries: ProfileInjuriesSchema.omit({ confirmedOn: true, attemptId: true }).optional(),
    parQ: ProfileParQSchema.omit({ confirmedOn: true }).optional(),
    planMode: z.enum(['basic', 'advanced']).optional(),
    selfHistory: SelfHistorySchema.optional(),
    selfResult: SelfResultSchema.optional(),
    effortActivityId: id.optional(),
  })
  .refine((form) => Object.keys(form).length > 0);
export type ProfilePatch = z.infer<typeof ProfilePatchSchema>;

export const ProfileRequiredCodeSchema = z.enum([
  'race',
  'weekly_km',
  'weekly_run_count',
  'longest_run',
  'benchmark',
  'heart_rate',
  'resting_hr',
  'availability',
  'gym',
  'pain',
  'injury',
  'par_q',
]);

export const ProfileOptionalCodeSchema = z.enum([
  'night_hrv',
  'sleep',
  'run_checkin',
  'shoe_distance',
  'personal_best',
]);

export const ProfileItemStatusSchema = RequiredDataItemSchema.shape.status;
export const ProfileDecisionSchema = z.enum(['blocked', 'ready', 'benchmark_pending', 'easy_only']);
export const ProfileSupplementSchema = z.enum([
  'enter_race',
  'sync_garmin_history',
  'record_benchmark',
  'measure_hr_reference',
  'sync_resting_hr',
  'enter_availability',
  'confirm_gym',
  'confirm_pain',
  'confirm_injuries',
  'complete_par_q',
  'sync_night_hrv',
  'sync_sleep',
  'add_run_checkin',
  'enter_shoe_distance',
  'enter_personal_best',
  'refresh_race_temperature',
]);

const item = {
  status: ProfileItemStatusSchema,
  source: ProfileSourceSchema.nullable(),
  observedAt: observationDate.nullable(),
  /** Mốc cuối còn hạn. Ngày lịch gồm trọn ngày; timestamp so chính xác theo giờ. */
  expiresAt: observationDate.nullable(),
  supplement: ProfileSupplementSchema,
};
export const ProfileRequiredItemSchema = z.strictObject({
  code: ProfileRequiredCodeSchema,
  ...item,
});
export const ProfileOptionalItemSchema = z.strictObject({
  code: ProfileOptionalCodeSchema,
  ...item,
});
export const ProfileTemperatureItemSchema = z.strictObject({
  code: z.literal('race_forecast'),
  ...item,
});
export type ProfileRequiredItem = z.infer<typeof ProfileRequiredItemSchema>;
export type ProfileOptionalItem = z.infer<typeof ProfileOptionalItemSchema>;
export type ProfileTemperatureItem = z.infer<typeof ProfileTemperatureItemSchema>;

export const PlanReadinessBlockedSchema = z.strictObject({
  error: z.strictObject({ code: z.literal('plan_inputs_unavailable'), message: z.string() }),
  requiredItems: z.array(ProfileRequiredItemSchema),
});
export type PlanReadinessBlocked = z.infer<typeof PlanReadinessBlockedSchema>;

export const PlanReadinessResultSchema = z.strictObject({
  decision: ProfileDecisionSchema,
  /** Chế độ lập plan đang chọn (T59). */
  planMode: z.enum(['basic', 'advanced']),
  /** Nguồn của `benchmark`: có bằng chứng, thành tích tự khai, hay ước lượng từ pace thoải mái. */
  paceBasis: z.enum(['benchmark', 'self_reported_result']),
  /** Mục bắt buộc được miễn ở chế độ đang chọn (Cơ bản: nhịp tim, tim nghỉ, gym). */
  waived: z.array(ProfileRequiredCodeSchema),
  requiredItems: z
    .array(ProfileRequiredItemSchema)
    .length(ProfileRequiredCodeSchema.options.length)
    .refine((items) => new Set(items.map(({ code }) => code)).size === items.length),
  optionalItems: z
    .array(ProfileOptionalItemSchema)
    .length(ProfileOptionalCodeSchema.options.length)
    .refine((items) => new Set(items.map(({ code }) => code)).size === items.length),
  raceTemperature: ProfileTemperatureItemSchema,
  /** Các giá trị còn dùng được để dựng snapshot cho engine. */
  raceTemperatureC: temperatureC.unwrap().nullable(),
  benchmark: BenchmarkCandidateSchema.nullable(),
  heartRate,
  advisory: z.literal('CONSULT_DOCTOR').nullable(),
  easyIntensity: z
    .discriminatedUnion('method', [
      z.strictObject({ method: z.literal('heart_rate'), basis: z.enum(['lthr', 'hrmax']) }),
      z.strictObject({ method: z.literal('rpe'), min: z.literal(2), max: z.literal(3) }),
    ])
    .nullable(),
});

export type PlanReadinessResult = z.infer<typeof PlanReadinessResultSchema>;

const SavedProfileFormsSchema = PlanProfileItemsSchema.pick({
  race: true,
  availability: true,
  gym: true,
  parQ: true,
  selfHistory: true,
  selfResult: true,
});

export const ProfilePlanDataSchema = PlanReadinessResultSchema.extend({
  saved: SavedProfileFormsSchema,
});
export type ProfilePlanData = z.infer<typeof ProfilePlanDataSchema>;
