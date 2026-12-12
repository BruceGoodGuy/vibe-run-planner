import { z } from 'zod';
import { LocalDateSchema } from './local-date';
import { checkPlanSteps, PlanInstructionSchema, type PlanInstruction } from './plan-import';

/**
 * Chỉ dẫn sửa một bài (T26): tên, loại, ngày và các bước. Pace, nhịp tim, km và mục tiêu do máy
 * chủ tính lại nên không có trong schema.
 */
const edit = PlanInstructionSchema.extend({ date: LocalDateSchema });

function limitSteps({ steps }: Pick<PlanInstruction, 'steps'>, ctx: z.RefinementCtx) {
  const { issue } = checkPlanSteps(steps);
  if (issue) ctx.addIssue({ code: 'custom', path: ['steps'], message: issue });
}

export const WorkoutEditSchema = edit.superRefine(limitSteps);

/** `seq` là thứ tự của bài trong lịch gốc. Bài dời ngày vẫn giữ `seq`. */
export const PlanWorkoutEditSchema = edit
  .extend({ seq: z.int().positive() })
  .superRefine(limitSteps);

/** Đầu vào của plan đã sửa: snapshot gốc giữ nguyên, kèm chỉ dẫn mới nhất của từng bài. */
export const EditedPlanSnapshotSchema = z.strictObject({
  format: z.literal('runplanner.plan-edit-snapshot/v1'),
  base: z.unknown(),
  edits: z
    .array(PlanWorkoutEditSchema)
    .min(1)
    .refine((edits) => edits.every(({ seq }, i) => i === 0 || seq > edits[i - 1]!.seq)),
});

export type WorkoutEdit = z.infer<typeof WorkoutEditSchema>;
export type PlanWorkoutEdit = z.infer<typeof PlanWorkoutEditSchema>;
