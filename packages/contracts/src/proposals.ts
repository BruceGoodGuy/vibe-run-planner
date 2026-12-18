import { z } from 'zod';
import { PainLocationSchema } from './checkin';
import { LocalDateSchema } from './local-date';
import { RuleCodeSchema } from './plan-check';

const workout = z.strictObject({
  date: LocalDateSchema,
  title: z.string(),
  kind: z.string(),
  /** Tổng thời lượng các bước; `null` khi bài không ghi thời lượng. */
  durationS: z.number().nonnegative().nullable(),
});

/** Một đề xuất trong hộp thư (T28). Mọi số do code tính; AI không sinh đề xuất ở đây. */
export const ProposalSchema = z.strictObject({
  id: z.string().min(1),
  source: z.enum(['ai', 'readiness', 'rule']),
  status: z.enum(['pending', 'accepted', 'rejected', 'applied']),
  createdAt: z.iso.datetime(),
  decidedAt: z.iso.datetime().nullable(),
  /** Loại đề xuất app đọc được; `unknown` thì chỉ cho từ chối. */
  kind: z.enum(['pain_skip_hard', 'unknown']),
  painLocations: z.array(PainLocationSchema),
  before: workout.nullable(),
  after: workout.nullable(),
  /** Kết quả kiểm tra plan lúc tạo đề xuất (spec §7). Không đạt thì không có nút Duyệt. */
  approvable: z.boolean(),
  failedRules: z.array(RuleCodeSchema),
});

export const ProposalsSchema = z.strictObject({
  pending: z.array(ProposalSchema),
  decided: z.array(ProposalSchema),
});

export type Proposal = z.infer<typeof ProposalSchema>;
export type Proposals = z.infer<typeof ProposalsSchema>;
