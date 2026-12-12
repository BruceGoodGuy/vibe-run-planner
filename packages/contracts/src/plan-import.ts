import { z } from 'zod';
import { LocalDateSchema } from './local-date';

export const PLAN_IMPORT_MAX_BYTES = 256 * 1024;
export const PLAN_IMPORT_DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
export const PLAN_IMPORT_LIMITS = {
  weeks: 27,
  workouts: 7,
  nodes: 24,
  workoutSteps: 60,
  planSteps: 3000,
} as const;

// Một dòng: chặn ký tự điều khiển, ngắt dòng Unicode, surrogate lẻ và ký tự đổi chiều bidi.
export const PlanImportTextSchema = z
  .string()
  .regex(/^[^\p{Cc}\p{Cs}\p{Zl}\p{Zp}\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]*$/u)
  .trim()
  .min(1)
  .max(100);

const zone = z.enum(['E', 'M', 'T', 'I', 'R', 'HM']);
const distanceStep = z.strictObject({ zone, distance_m: z.int().min(1).max(100_000) });
const durationStep = z.strictObject({ zone, duration_s: z.int().min(1).max(86_400) });
const step = z.union([distanceStep, durationStep]);
const repeat = z.strictObject({
  repeat: z.int().min(2).max(12),
  steps: z
    .array(step)
    .min(1)
    .max(PLAN_IMPORT_LIMITS.nodes - 1),
});
/** Tên, loại và các bước của một bài. Dùng chung cho import và sửa bài. */
export const PlanInstructionSchema = z.strictObject({
  kind: z.enum(['easy', 'recovery', 'long', 'tempo', 'interval', 'race_specific']),
  title: PlanImportTextSchema,
  steps: z
    .array(z.union([distanceStep, durationStep, repeat]))
    .min(1)
    .max(PLAN_IMPORT_LIMITS.nodes),
});
const workout = z.strictObject({
  day: z.enum(PLAN_IMPORT_DAYS),
  ...PlanInstructionSchema.shape,
});

/** Trần số nút (cả khối và bước con) và số bước sau khi bung lặp của một bài. */
export function checkPlanSteps(steps: PlanInstruction['steps']) {
  let nodes = 0;
  let expanded = 0;
  for (const node of steps) {
    nodes += 'repeat' in node ? 1 + node.steps.length : 1;
    expanded += 'repeat' in node ? node.repeat * node.steps.length : 1;
  }
  const issue =
    nodes > PLAN_IMPORT_LIMITS.nodes
      ? ('too_many_nodes' as const)
      : expanded > PLAN_IMPORT_LIMITS.workoutSteps
        ? ('too_many_workout_steps' as const)
        : null;
  return { expanded, issue };
}

export const PlanImportV1Schema = z
  .strictObject({
    format: z.literal('runplanner.plan/v1'),
    name: PlanImportTextSchema,
    goal: z.strictObject({
      distance_m: z.literal([5000, 10000, 21097.5, 42195]),
      race_date: LocalDateSchema,
    }),
    start_date: LocalDateSchema,
    weeks: z
      .array(
        z.strictObject({
          week: z.int().min(1).max(PLAN_IMPORT_LIMITS.weeks),
          workouts: z.array(workout).max(PLAN_IMPORT_LIMITS.workouts),
        }),
      )
      .min(1)
      .max(PLAN_IMPORT_LIMITS.weeks),
  })
  .superRefine(({ weeks }, ctx) => {
    let totalSteps = 0;
    for (const [i, week] of weeks.entries()) {
      if (week.week !== i + 1) {
        ctx.addIssue({ code: 'custom', path: ['weeks', i, 'week'], message: 'week_sequence' });
      }
      const days = new Set<string>();
      for (const [j, run] of week.workouts.entries()) {
        const path = ['weeks', i, 'workouts', j];
        if (days.has(run.day)) {
          ctx.addIssue({ code: 'custom', path: [...path, 'day'], message: 'duplicate_day' });
        }
        days.add(run.day);
        const { expanded, issue } = checkPlanSteps(run.steps);
        if (issue) ctx.addIssue({ code: 'custom', path: [...path, 'steps'], message: issue });
        totalSteps += expanded;
      }
    }
    if (totalSteps > PLAN_IMPORT_LIMITS.planSteps) {
      ctx.addIssue({ code: 'custom', path: ['weeks'], message: 'too_many_plan_steps' });
    }
  });

export type PlanImportV1 = z.infer<typeof PlanImportV1Schema>;
export type PlanImportWorkout = PlanImportV1['weeks'][number]['workouts'][number];
export type PlanImportStep = z.infer<typeof step>;
export type PlanInstruction = z.infer<typeof PlanInstructionSchema>;

/** Vùng tập được dùng trong từng loại bài. */
export const PLAN_WORKOUT_ZONES: Record<
  PlanInstruction['kind'],
  readonly PlanImportStep['zone'][]
> = {
  easy: ['E', 'R'],
  recovery: ['E'],
  long: ['E', 'M', 'HM'],
  tempo: ['E', 'T'],
  interval: ['E', 'I'],
  race_specific: ['E', 'M', 'HM'],
};
export type PlanImportIssue = z.infer<typeof PlanImportIssueSchema>;

export const PlanImportIssueSchema = z.strictObject({
  path: z.array(z.union([z.string(), z.int().nonnegative()])),
  message: z.string(),
});

export function planImportJsonSchema() {
  return {
    ...z.toJSONSchema(PlanImportV1Schema, { io: 'input' }),
    title: 'runplanner.plan/v1',
    description:
      'Tuần liên tiếp từ 1 theo lịch thứ Hai–Chủ nhật. Mỗi ngày một bài. Tối đa 24 nút mỗi bài (tính cả khối và bước con), 60 bước mỗi bài và 3.000 bước mỗi plan sau khi bung lặp. Máy chủ kiểm tiếp lịch, vùng tập và an toàn.',
  };
}
