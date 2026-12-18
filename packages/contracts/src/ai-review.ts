import { z } from 'zod';

export const ClaimKindSchema = z.enum(['quan_sat', 'goi_y', 'du_doan']);

/** Đầu ra AI phải theo đúng dạng này (spec §11.4); sai dạng thì bỏ cả lượt, không hiện gì. */
export const AiReviewOutputSchema = z.object({
  claims: z
    .array(
      z.object({
        text: z.string().trim().min(1).max(400),
        evidence: z
          .array(
            z.object({
              metric_id: z.string().regex(/^[a-z0-9_]{1,64}$/u),
              value: z.number().finite(),
            }),
          )
          .max(8),
        kind: ClaimKindSchema,
      }),
    )
    .max(8),
});

export const RejectReasonSchema = z.enum([
  'no_evidence',
  'unknown_metric',
  'value_mismatch',
  'number_without_evidence',
  'prediction',
]);

export const AiReviewClaimSchema = z.strictObject({
  text: z.string(),
  kind: ClaimKindSchema,
  evidence: z.array(z.strictObject({ metric_id: z.string(), value: z.number() })),
  shown: z.boolean(),
  reasons: z.array(RejectReasonSchema),
});

/** Nhận xét AI của một buổi chạy, đã qua bộ kiểm chứng. */
export const AiReviewSchema = z.discriminatedUnion('status', [
  z.strictObject({
    status: z.literal('ready'),
    model: z.string(),
    createdAt: z.iso.datetime({ precision: 3 }),
    claims: z.array(AiReviewClaimSchema),
  }),
  /** Chưa có nhận xét; `configured` false khi máy chủ chưa có key AI. */
  z.strictObject({ status: z.literal('none'), configured: z.boolean() }),
  /** AI trả sai dạng hoặc gọi lỗi: không hiện câu nào. */
  z.strictObject({ status: z.literal('failed'), configured: z.boolean() }),
]);

export type AiReviewOutput = z.infer<typeof AiReviewOutputSchema>;
export type AiReview = z.infer<typeof AiReviewSchema>;
export type AiReviewClaim = z.infer<typeof AiReviewClaimSchema>;

/** Phần cần đọc của phản hồi `chat/completions` (endpoint tương thích OpenAI của AI Gateway). */
export const AiChatResponseSchema = z.object({
  choices: z.array(z.object({ message: z.object({ content: z.string().max(16_000) }) })).min(1),
});

/** Cột `insights.verification`: kết quả kiểm chứng từng câu; `failed` khi AI trả sai dạng. */
export const AiReviewVerificationSchema = z.discriminatedUnion('status', [
  z.strictObject({ status: z.literal('ready'), claims: z.array(AiReviewClaimSchema).max(8) }),
  z.strictObject({ status: z.literal('failed') }),
]);
export type AiReviewVerification = z.infer<typeof AiReviewVerificationSchema>;
