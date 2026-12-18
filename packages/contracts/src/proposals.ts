import { z } from 'zod';
import { PainLocationSchema } from './checkin';
import { LocalDateSchema } from './local-date';
import { RuleCodeSchema } from './plan-check';
import { WorkoutEditSchema } from './plan-edit';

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
  kind: z.enum(['pain_skip_hard', 'hrv_skip_hard', 'unknown']),
  painLocations: z.array(PainLocationSchema),
  /** HRV 7 ngày và ngưỡng thấp (ms) lúc tạo đề xuất HRV (T65); loại khác là `null`. */
  hrv: z.strictObject({ mean7Ms: z.number().positive(), lowMs: z.number().positive() }).nullable(),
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

const id = z.string().trim().min(1).max(128);

/**
 * Đề xuất do mức sẵn sàng tạo (T65, spec §5): HRV 7 ngày thấp, đổi bài nặng hôm nay hoặc ngày
 * mai thành chạy nhẹ. Người dùng bấm tạo; chỉ chờ duyệt, không tự áp dụng.
 */
export const HrvProposalDiffV1Schema = z.strictObject({
  format: z.literal('runplanner.proposal.hrv-skip-hard/v1'),
  planId: id,
  planRevision: z.string().min(1).max(256),
  workoutId: id,
  hrv: z.strictObject({ mean7Ms: z.number().positive(), lowMs: z.number().positive() }),
  edit: WorkoutEditSchema,
});
export type HrvProposalDiffV1 = z.infer<typeof HrvProposalDiffV1Schema>;

/** `POST /api/proposals/readiness` (T65): đề xuất vừa tạo, hoặc đề xuất cùng loại đang chờ. */
export const ReadinessProposalCreatedSchema = z.strictObject({
  id: z.string().min(1).nullable(),
  created: z.boolean(),
});
export type ReadinessProposalCreated = z.infer<typeof ReadinessProposalCreatedSchema>;
