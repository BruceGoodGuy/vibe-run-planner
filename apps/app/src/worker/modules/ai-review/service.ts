import {
  ActivityMetricsV1Schema,
  AiReviewOutputSchema,
  err,
  ok,
  type ActivityRecord,
  type AiReview,
  type AiReviewVerification,
  type IsoTimestamp,
  type RepoError,
  type Result,
} from '@run-planner/contracts';
import { reviewCatalog, verifyClaims } from '@run-planner/domain';
import { AI_REVIEW_PROMPT_VERSION, buildReviewPrompt } from './prompt';

export interface ReviewWriter {
  readonly model: string;
  write(prompt: { system: string; user: string }): Promise<Result<string, 'ai_failed'>>;
}

interface ReviewRow {
  readonly model: string;
  readonly createdAt: IsoTimestamp;
  readonly verification: AiReviewVerification;
}

export interface AiReviewDeps {
  readonly now: () => IsoTimestamp;
  /** `null` khi máy chủ chưa có key AI: không gọi gì ra ngoài. */
  readonly writer: ReviewWriter | null;
  readonly activities: {
    get(id: string): Promise<Result<ActivityRecord, RepoError>>;
    latestRpe(id: string, asOf: IsoTimestamp): Promise<Result<number | undefined, RepoError>>;
  };
  readonly insights: {
    saveReview(review: {
      activityId: string;
      model: string;
      promptVersion: string;
      prompt: string;
      rawOutput: string;
      verification: AiReviewVerification;
    }): Promise<Result<ReviewRow, RepoError>>;
    latestReview(activityId: string): Promise<Result<ReviewRow | null, RepoError>>;
    countSince(since: IsoTimestamp): Promise<number>;
  };
}

export type AiReviewError =
  'not_found' | 'not_configured' | 'daily_limit' | 'ai_failed' | 'internal';

/** Số lần gọi AI tối đa mỗi người mỗi 24 giờ: chặn chi phí khi bấm lại liên tục. */
export const AI_REVIEW_DAILY_LIMIT = 20;
const RAW_OUTPUT_MAX = 16_000;

/** Đầu ra có thể bọc trong ```json ... ```: lấy đối tượng JSON ngoài cùng. */
function parseOutput(raw: string) {
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    const parsed = AiReviewOutputSchema.safeParse(JSON.parse(raw.slice(start, end + 1)));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

function toDto(row: ReviewRow, configured: boolean): AiReview {
  if (row.verification.status === 'failed') return { status: 'failed', configured };
  return {
    status: 'ready',
    model: row.model,
    createdAt: row.createdAt,
    claims: row.verification.claims,
  };
}

function repoError(error: RepoError): 'not_found' | 'internal' {
  return error === 'not_found' ? 'not_found' : 'internal';
}

/**
 * Nhận xét AI có kiểm chứng (T23, spec §11.4). AI chỉ viết câu; mọi số do code tính, và từng câu
 * được so lại với bộ chỉ số trước khi hiện. Câu bị loại vẫn trả về kèm lý do để người dùng thấy.
 */
export function createAiReviewService(deps: AiReviewDeps) {
  const configured = deps.writer !== null;
  return {
    async read(activityId: string): Promise<Result<AiReview, AiReviewError>> {
      const activity = await deps.activities.get(activityId);
      if (!activity.ok) return err(repoError(activity.error));
      const latest = await deps.insights.latestReview(activityId);
      if (!latest.ok) return err(repoError(latest.error));
      return ok(latest.value ? toDto(latest.value, configured) : { status: 'none', configured });
    },

    async generate(activityId: string): Promise<Result<AiReview, AiReviewError>> {
      const writer = deps.writer;
      if (!writer) return err('not_configured');
      const now = deps.now();
      const activity = await deps.activities.get(activityId);
      if (!activity.ok) return err(repoError(activity.error));
      const since = new Date(Date.parse(now) - 24 * 3600 * 1000).toISOString();
      if ((await deps.insights.countSince(since)) >= AI_REVIEW_DAILY_LIMIT)
        return err('daily_limit');
      const rpe = await deps.activities.latestRpe(activityId, now);
      if (!rpe.ok) return err(repoError(rpe.error));

      const a = activity.value;
      const metrics = ActivityMetricsV1Schema.safeParse(a.metrics);
      const catalog = reviewCatalog({
        distanceM: a.distanceM,
        durationS: a.durationS,
        avgHr: a.avgHr,
        maxHr: a.maxHr,
        rpe: rpe.value ?? null,
        metrics: metrics.success ? metrics.data : null,
      });
      const prompt = buildReviewPrompt(catalog);
      const raw = await writer.write(prompt);
      if (!raw.ok) {
        // Lượt lỗi vẫn có thể bị tính tiền: lưu lại để trần ngày đếm cả lượt này.
        const saved = await deps.insights.saveReview({
          activityId,
          model: writer.model,
          promptVersion: AI_REVIEW_PROMPT_VERSION,
          prompt: JSON.stringify(prompt),
          rawOutput: '',
          verification: { status: 'failed' },
        });
        return saved.ok ? err('ai_failed') : err(repoError(saved.error));
      }

      const output = parseOutput(raw.value);
      const verification: AiReviewVerification = output
        ? {
            status: 'ready',
            claims: verifyClaims(output.claims, catalog).map((v) => ({
              text: v.text,
              kind: v.kind,
              // Chip dẫn chứng hiện số app đã tính, không phải số AI viết (lệch ±1 bước vẫn qua).
              evidence: v.evidence.map(({ metric_id, value }) => ({
                metric_id,
                value: catalog.get(metric_id)?.value ?? value,
              })),
              shown: v.shown,
              reasons: [...v.reasons],
            })),
          }
        : { status: 'failed' };
      const saved = await deps.insights.saveReview({
        activityId,
        model: writer.model,
        promptVersion: AI_REVIEW_PROMPT_VERSION,
        prompt: JSON.stringify(prompt),
        rawOutput: raw.value.slice(0, RAW_OUTPUT_MAX),
        verification,
      });
      if (!saved.ok) return err(repoError(saved.error));
      return ok(toDto(saved.value, true));
    },
  };
}
