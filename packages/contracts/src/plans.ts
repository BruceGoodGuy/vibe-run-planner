import { z } from 'zod';
import { CrazyPreviewRequestSchema } from './crazy-preview';
import { LocalDateSchema } from './local-date';
import { GoalTierSchema } from './goal';
import { CrazyPlanPreviewSchema, StandardPlanPreviewSchema } from './plan';
import { PlanCheckSchema, PlanWarningSchema } from './plan-check';
import { WorkoutEditSchema } from './plan-edit';
import { PlanImportIssueSchema, PlanImportV1Schema } from './plan-import';
import { ProfileAttemptIdSchema, ProfileRequiredItemSchema } from './profile';

export const PlanIdSchema = z.uuid();
export const PlanNameSchema = z.string().trim().min(1).max(100);
export const PlanRevisionSchema = z.string().regex(/^[a-f0-9]{64}$/);
export const PlanIfMatchSchema = z
  .string()
  .regex(/^"[a-f0-9]{64}"$/)
  .transform((value) => value.slice(1, -1));
const normal = z.strictObject({ name: PlanNameSchema, kind: z.literal('normal') });
const crazy = CrazyPreviewRequestSchema.omit({ race: true }).extend({
  name: PlanNameSchema,
  kind: z.literal('crazy'),
  goalTier: GoalTierSchema.optional(),
});
export const PlanPreviewRequestSchema = z.discriminatedUnion('kind', [normal, crazy]);
export const SavePlanRequestSchema = z.discriminatedUnion('kind', [
  normal.extend({ saveId: PlanIdSchema, revision: PlanRevisionSchema }),
  crazy.extend({ saveId: PlanIdSchema, revision: PlanRevisionSchema }),
]);
const planRef = z.strictObject({ id: PlanIdSchema, revision: PlanRevisionSchema });
const activePlan = planRef.extend({ name: PlanNameSchema });
export const ActivatePlanRequestSchema = z.strictObject({ expectedActive: planRef.nullable() });
export const PlanCursorSchema = PlanIdSchema;
export const PLAN_PAGE_SIZE = 50;

const draft = z.strictObject({
  startDate: LocalDateSchema,
  revision: PlanRevisionSchema,
  check: PlanCheckSchema,
});
const normalDraft = draft.extend({
  kind: z.literal('normal'),
  request: normal,
  plan: StandardPlanPreviewSchema,
  /** Lịch do engine sinh chỉ có cảnh báo sau khi sửa bài. */
  warnings: z.array(PlanWarningSchema).optional(),
});
const crazyDraft = draft.extend({
  kind: z.literal('crazy'),
  request: crazy,
  plan: CrazyPlanPreviewSchema,
  warnings: z.array(PlanWarningSchema).optional(),
});
const importDraft = draft.extend({
  kind: z.literal('import'),
  request: PlanImportV1Schema,
  plan: StandardPlanPreviewSchema,
  warnings: z.array(PlanWarningSchema),
});
export const PlanPreviewSchema = z.discriminatedUnion('kind', [
  normalDraft,
  crazyDraft,
  importDraft,
]);
const storage = {
  format: z.literal(1),
  attemptId: ProfileAttemptIdSchema.optional(),
  profileRevision: PlanRevisionSchema,
};
export const StoredPlanDataSchema = z.discriminatedUnion('kind', [
  normalDraft.extend(storage),
  crazyDraft.extend(storage),
  importDraft.extend({
    ...storage,
    // Suy lại cờ tóm tắt khi đọc. Kích hoạt vẫn chạy lại toàn bộ validator.
    check: z.strictObject(PlanCheckSchema.shape).transform((check) => ({
      ...check,
      approvable: check.results.every(
        ({ severity, status }) => severity !== 'block' || status !== 'fail',
      ),
    })),
  }),
]);

const status = z.enum(['draft', 'active', 'archived']);
const saved = {
  id: PlanIdSchema,
  status,
  active: activePlan.nullable(),
  today: LocalDateSchema,
  /** ID các bài theo ngày. Mỗi ngày tối đa một bài. */
  workouts: z.array(z.strictObject({ id: PlanIdSchema, date: LocalDateSchema })),
};
export const PlanDetailSchema = z.discriminatedUnion('kind', [
  normalDraft.extend(saved),
  crazyDraft.extend(saved),
  importDraft.extend(saved),
]);
/** Dữ liệu cho màn sửa một bài. */
export const WorkoutEditorSchema = z.strictObject({
  plan: PlanDetailSchema,
  workoutId: PlanIdSchema,
  form: WorkoutEditSchema,
  /** Plan chưa có pace từ mốc hoặc chỉ chạy nhẹ: chỉ đổi được tên và ngày. */
  stepsEditable: z.boolean(),
  /** Ngày xếp được bài: cùng tuần, cùng giai đoạn, còn trống, từ hôm nay trở đi. */
  dates: z.array(LocalDateSchema),
  /** Hạn dùng theo ngày nếu mốc tính pace trong snapshot của plan active đã quá hạn. */
  expiredSnapshotBenchmarkAgeDays: z.int().positive().optional(),
});
export const PlanSummarySchema = planRef.extend({
  name: PlanNameSchema,
  kind: z.enum(['normal', 'crazy', 'import']),
  status,
  startDate: LocalDateSchema,
  raceDate: LocalDateSchema,
  distanceM: z.number().positive(),
  weeks: z.int().nonnegative(),
  createdAt: z.iso.datetime(),
});
export const PlansListSchema = z.strictObject({
  active: PlanSummarySchema.nullable(),
  items: z.array(PlanSummarySchema).max(PLAN_PAGE_SIZE),
  nextCursor: PlanCursorSchema.nullable(),
});
export const PlanErrorDetailsSchema = z.object({
  check: PlanCheckSchema.optional(),
  requiredItems: z.array(ProfileRequiredItemSchema).optional(),
  reason: z.string().optional(),
  suggestion: z.enum(['crazy', 'standard']).optional(),
  minimumWeeks: z.int().positive().optional(),
  maximumDays: z.int().positive().optional(),
  issues: z.array(PlanImportIssueSchema).max(20).optional(),
});

export type PlanPreviewRequest = z.infer<typeof PlanPreviewRequestSchema>;
export type SavePlanRequest = z.infer<typeof SavePlanRequestSchema>;
export type ActivatePlanRequest = z.infer<typeof ActivatePlanRequestSchema>;
export type PlanPreview = z.infer<typeof PlanPreviewSchema>;
export type PlanDetail = z.infer<typeof PlanDetailSchema>;
export type WorkoutEditor = z.infer<typeof WorkoutEditorSchema>;
export type PlanSummary = z.infer<typeof PlanSummarySchema>;
export type PlansList = z.infer<typeof PlansListSchema>;
export type StoredPlanData = z.infer<typeof StoredPlanDataSchema>;
export type ActivePlanRef = z.infer<typeof planRef>;
export type PlanErrorDetails = z.infer<typeof PlanErrorDetailsSchema>;
export type PlanWorkout = PlanPreview['plan']['weeks'][number]['workouts'][number];
