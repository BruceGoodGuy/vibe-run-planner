import { z } from 'zod';
import { PlanCheckSchema } from './plan-check';

export const PlanCheckDraftSchema = z.strictObject({
  check: PlanCheckSchema,
  plan: z.strictObject({
    distanceM: z.number().positive(),
    daysToRace: z.int().positive(),
  }),
});

export type PlanCheckDraft = z.infer<typeof PlanCheckDraftSchema>;
