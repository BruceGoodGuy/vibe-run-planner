import {
  AiReviewVerificationSchema,
  err,
  ok,
  type AiReviewVerification,
  type IsoTimestamp,
  type RepoError,
  type Result,
} from '@run-planner/contracts';
import { and, count, desc, eq, gte, sql } from 'drizzle-orm';
import { isForeignKeyViolation, parseJson, type Db, type RepoDeps } from '../client';
import { insights } from '../schema';

export interface AiReviewWrite {
  readonly activityId: string;
  readonly model: string;
  readonly promptVersion: string;
  readonly prompt: string;
  readonly rawOutput: string;
  readonly verification: AiReviewVerification;
}

export interface AiReviewRow {
  readonly model: string;
  readonly createdAt: IsoTimestamp;
  readonly verification: AiReviewVerification;
}

/** Nhận xét AI theo buổi chạy (T23). Lưu cả prompt và đầu ra thô để soát lại sau (spec §11.4). */
export function userInsightRepo(db: Db, deps: RepoDeps, userId: string) {
  return {
    /** Buổi chạy không thuộc người dùng này (FK ghép theo user) thì `not_found`. */
    async saveReview(review: AiReviewWrite): Promise<Result<AiReviewRow, RepoError>> {
      const createdAt = deps.now();
      try {
        await db.insert(insights).values({
          id: deps.newId(),
          userId,
          activityId: review.activityId,
          model: review.model,
          promptVersion: review.promptVersion,
          prompt: review.prompt,
          rawOutput: review.rawOutput,
          verification: JSON.stringify(review.verification),
          createdAt,
        });
      } catch (e) {
        if (isForeignKeyViolation(e)) return err('not_found');
        throw e;
      }
      return ok({ model: review.model, createdAt, verification: review.verification });
    },

    /** Số nhận xét đã tạo từ mốc `since` (chặn chi phí AI theo ngày). */
    async countSince(since: IsoTimestamp): Promise<number> {
      const [row] = await db
        .select({ n: count() })
        .from(insights)
        .where(and(eq(insights.userId, userId), gte(insights.createdAt, since)));
      return row?.n ?? 0;
    },

    /** Nhận xét mới nhất của buổi chạy, hoặc `null`. */
    async latestReview(activityId: string): Promise<Result<AiReviewRow | null, RepoError>> {
      const row = await db.query.insights.findFirst({
        columns: { model: true, createdAt: true, verification: true },
        where: and(eq(insights.userId, userId), eq(insights.activityId, activityId)),
        orderBy: [desc(insights.createdAt), desc(sql`${insights}.rowid`)],
      });
      if (!row) return ok(null);
      const verification = parseJson(AiReviewVerificationSchema, row.verification);
      if (!verification.ok) return verification;
      return ok({
        model: row.model,
        createdAt: row.createdAt,
        verification: verification.value,
      });
    },
  };
}
