import {
  CheckinActivitySchema,
  CheckinPainSchema,
  err,
  ok,
  type CheckinActivity,
  type CheckinEntry,
  type LocalDate,
  type PainLocation,
  type RepoError,
  type Result,
} from '@run-planner/contracts';
import {
  and,
  asc,
  desc,
  eq,
  exists,
  gt,
  gte,
  inArray,
  isNull,
  lt,
  notExists,
  sql,
  sum,
} from 'drizzle-orm';
import { alias } from 'drizzle-orm/sqlite-core';
import { isForeignKeyViolation, parseJson, type Db, type RepoDeps } from '../client';
import { activities, checkins, proposals, shoes } from '../schema';
import { runSport } from './plan-profile-repo';

export interface CheckinWrite {
  readonly clientId: string;
  readonly activityId: string;
  readonly rpe: number;
  readonly pain: readonly PainLocation[];
  readonly note: string;
  readonly shoeId: string | null;
}

export interface ShoeRow {
  readonly id: string;
  readonly name: string;
  readonly initialM: number;
  readonly runM: number;
  readonly replaceAtM: number | null;
}

const activityColumns = {
  id: activities.id,
  name: activities.name,
  localDate: activities.localDate,
  startAt: activities.startAt,
  distanceM: activities.distanceM,
  durationS: activities.durationS,
};

function toActivity(row: unknown): Result<CheckinActivity, RepoError> {
  const parsed = CheckinActivitySchema.safeParse(row);
  return parsed.success ? ok(parsed.data) : err('corrupt_row');
}

/** Check-in sau buổi chạy (T22). Mọi truy vấn lọc theo `userId`. */
export function userCheckinRepo(db: Db, deps: RepoDeps, userId: string) {
  const ownedActivity = eq(activities.userId, userId);
  const ownedRun = and(ownedActivity, runSport);

  async function latestPain(ids: readonly string[]) {
    if (ids.length === 0) return ok(new Map<string, PainLocation[]>());
    // Check-in mới nhất của từng buổi.
    const rows = await db
      .select({
        activityId: checkins.activityId,
        pain: checkins.pain,
        createdAt: checkins.createdAt,
      })
      .from(checkins)
      .where(and(eq(checkins.userId, userId), inArray(checkins.activityId, [...ids])))
      .orderBy(desc(checkins.createdAt), desc(sql`${checkins}.rowid`));
    const out = new Map<string, PainLocation[]>();
    for (const row of rows) {
      if (!row.activityId || out.has(row.activityId)) continue;
      const pain = row.pain === null ? ok([]) : parseJson(CheckinPainSchema, row.pain);
      if (!pain.ok) return pain;
      out.set(row.activityId, pain.value);
    }
    return ok(out);
  }

  /** Chỉ buổi chạy bộ của người dùng mới check-in được (buổi đạp xe, gym... là `not_found`). */
  async function activity(id: string): Promise<Result<CheckinActivity, RepoError>> {
    const [row] = await db
      .select(activityColumns)
      .from(activities)
      .where(and(ownedRun, eq(activities.id, id)))
      .limit(1);
    return row ? toActivity(row) : err('not_found');
  }

  return {
    activity,

    async latest(activityId: string): Promise<Result<CheckinEntry | null, RepoError>> {
      const [row] = await db
        .select({
          rpe: checkins.rpe,
          pain: checkins.pain,
          note: checkins.note,
          createdAt: checkins.createdAt,
          shoeId: activities.shoeId,
        })
        .from(checkins)
        .innerJoin(
          activities,
          and(eq(activities.id, checkins.activityId), eq(activities.userId, checkins.userId)),
        )
        .where(and(eq(checkins.userId, userId), eq(checkins.activityId, activityId)))
        .orderBy(desc(checkins.createdAt), desc(sql`${checkins}.rowid`))
        .limit(1);
      if (!row) return ok(null);
      if (row.rpe === null) return err('corrupt_row');
      const pain = row.pain === null ? ok([]) : parseJson(CheckinPainSchema, row.pain);
      if (!pain.ok) return pain;
      return ok({
        rpe: row.rpe,
        pain: pain.value,
        note: row.note ?? '',
        shoeId: row.shoeId,
        createdAt: row.createdAt,
      });
    },

    /**
     * Lưu check-in và gắn giày cho buổi chạy trong một batch. Trùng `clientId` thì không ghi gì
     * (gửi lại an toàn). Giày phải thuộc người dùng (FK ghép), sai thì `not_found`.
     */
    async save(input: CheckinWrite): Promise<Result<{ inserted: boolean }, RepoError>> {
      const id = deps.newId();
      try {
        const [inserted] = await db.batch([
          db
            .insert(checkins)
            .values({
              id,
              userId,
              activityId: input.activityId,
              rpe: input.rpe,
              pain: JSON.stringify(input.pain),
              note: input.note === '' ? null : input.note,
              clientId: input.clientId,
              createdAt: deps.now(),
            })
            .onConflictDoNothing({ target: [checkins.userId, checkins.clientId] })
            .returning({ id: checkins.id }),
          // Cùng batch (một giao dịch D1). Chỉ gắn giày khi check-in vừa ghi, để gửi lại không đổi giày.
          db
            .update(activities)
            .set({ shoeId: input.shoeId })
            .where(
              and(
                ownedActivity,
                eq(activities.id, input.activityId),
                exists(
                  db
                    .select({ one: sql`1` })
                    .from(checkins)
                    .where(eq(checkins.id, id)),
                ),
              ),
            ),
        ]);
        return ok({ inserted: inserted.length > 0 });
      } catch (e) {
        if (isForeignKeyViolation(e)) return err('not_found');
        throw e;
      }
    },

    /** Buổi chạy liền trước và liền sau (theo giờ bắt đầu), kèm đau của check-in mới nhất. */
    async painNeighbours(activityId: string) {
      const target = await activity(activityId);
      if (!target.ok) return target;
      const { startAt } = target.value;
      const [before, after] = await db.batch([
        db
          .select({ id: activities.id })
          .from(activities)
          .where(and(ownedRun, lt(activities.startAt, startAt)))
          .orderBy(desc(activities.startAt), desc(activities.id))
          .limit(1),
        db
          .select({ id: activities.id })
          .from(activities)
          .where(and(ownedRun, gt(activities.startAt, startAt)))
          .orderBy(asc(activities.startAt), asc(activities.id))
          .limit(1),
      ]);
      const ids = [before[0]?.id, activityId, after[0]?.id].filter(
        (id): id is string => id !== undefined,
      );
      const pain = await latestPain(ids);
      if (!pain.ok) return pain;
      return ok(ids.map((id) => ({ activityId: id, pain: pain.value.get(id) ?? null })));
    },

    /** Buổi chạy từ `from` chưa có check-in, mới nhất trước. */
    async pending(from: LocalDate, limit = 20): Promise<Result<CheckinActivity[], RepoError>> {
      const rows = await db
        .select(activityColumns)
        .from(activities)
        .where(
          and(
            ownedRun,
            gte(activities.localDate, from),
            notExists(
              db
                .select({ one: sql`1` })
                .from(checkins)
                .where(and(eq(checkins.userId, userId), eq(checkins.activityId, activities.id))),
            ),
          ),
        )
        .orderBy(desc(activities.startAt))
        .limit(limit);
      const out: CheckinActivity[] = [];
      for (const row of rows) {
        const parsed = toActivity(row);
        if (!parsed.ok) return parsed;
        out.push(parsed.value);
      }
      return ok(out);
    },
  };
}

/** Trần số giày đang dùng mỗi người: chặn bảng và response phình ra. */
export const MAX_ACTIVE_SHOES = 50;

/** Giày của người dùng, kèm tổng quãng đường các buổi đã gắn. */
export function userShoeRepo(db: Db, deps: RepoDeps, userId: string) {
  // Alias để cột trong subquery luôn kèm tên bảng (không lẫn với cột cùng tên của `shoes`).
  const ran = alias(activities, 'ran');
  const runM = sql<number>`coalesce((${db
    .select({ total: sum(ran.distanceM) })
    .from(ran)
    .where(and(eq(ran.userId, shoes.userId), eq(ran.shoeId, shoes.id)))}), 0)`;
  const columns = {
    id: shoes.id,
    name: shoes.name,
    initialM: shoes.initialDistanceM,
    replaceAtM: shoes.replaceAtM,
    runM,
  };
  const active = and(eq(shoes.userId, userId), isNull(shoes.retiredAt));

  return {
    async list(): Promise<ShoeRow[]> {
      return db
        .select(columns)
        .from(shoes)
        .where(active)
        .orderBy(asc(shoes.createdAt), asc(shoes.id))
        .limit(MAX_ACTIVE_SHOES);
    },

    async get(id: string): Promise<Result<ShoeRow, RepoError>> {
      const [row] = await db
        .select(columns)
        .from(shoes)
        .where(and(active, eq(shoes.id, id)))
        .limit(1);
      return row ? ok(row) : err('not_found');
    },

    /** Quá `MAX_ACTIVE_SHOES` đôi đang dùng thì `conflict`. */
    async create(input: {
      readonly name: string;
      readonly initialDistanceM: number;
      readonly replaceAtM: number | null;
    }): Promise<Result<string, RepoError>> {
      const [count] = await db
        .select({ n: sql<number>`count(*)` })
        .from(shoes)
        .where(active);
      if ((count?.n ?? 0) >= MAX_ACTIVE_SHOES) return err('conflict');
      const id = deps.newId();
      await db.insert(shoes).values({
        id,
        userId,
        name: input.name,
        initialDistanceM: input.initialDistanceM,
        replaceAtM: input.replaceAtM,
        createdAt: deps.now(),
      });
      return ok(id);
    },
  };
}

/** Đề xuất (T22 chỉ tạo đề xuất theo quy tắc; đọc, duyệt và áp dụng ở T28). */
export function userProposalRepo(db: Db, deps: RepoDeps, userId: string) {
  return {
    /**
     * Tạo đề xuất quy tắc nếu plan chưa có đề xuất cùng nguồn và `format` đang chờ. Trả `null`
     * khi đã có. `source` mặc định `rule`; mức sẵn sàng (T65) dùng `readiness`.
     */
    async createRuleIfNoPending(input: {
      readonly source?: 'readiness' | 'rule';
      readonly planId: string;
      readonly format: string;
      readonly diff: string;
      readonly validation: string;
      readonly reason: string;
    }): Promise<Result<string | null, RepoError>> {
      const id = deps.newId();
      const now = deps.now();
      const source = input.source ?? 'rule';
      try {
        const rows = await db
          .insert(proposals)
          .select(
            db
              .select({
                id: sql`${id}`.as('id'),
                userId: sql`${userId}`.as('user_id'),
                planId: sql`${input.planId}`.as('plan_id'),
                source: sql`${source}`.as('source'),
                diff: sql`${input.diff}`.as('diff'),
                validation: sql`${input.validation}`.as('validation'),
                status: sql`'pending'`.as('status'),
                reason: sql`${input.reason}`.as('reason'),
                createdAt: sql`${now}`.as('created_at'),
                decidedAt: sql`null`.as('decided_at'),
              })
              .from(sql`(select 1)`)
              .where(
                notExists(
                  db
                    .select({ one: sql`1` })
                    .from(proposals)
                    .where(
                      and(
                        eq(proposals.userId, userId),
                        eq(proposals.planId, input.planId),
                        eq(proposals.source, source),
                        eq(proposals.status, 'pending'),
                        sql`json_extract(${proposals.diff}, '$.format') = ${input.format}`,
                      ),
                    ),
                ),
              ),
          )
          .returning({ id: proposals.id });
        return ok(rows[0]?.id ?? null);
      } catch (e) {
        if (isForeignKeyViolation(e)) return err('not_found');
        throw e;
      }
    },

    /** Đề xuất của người dùng: chờ duyệt trước, rồi mới nhất trước (T28). Tối đa 50. */
    async list(): Promise<ProposalRow[]> {
      return db
        .select(proposalColumns)
        .from(proposals)
        .where(eq(proposals.userId, userId))
        .orderBy(
          sql`case when ${proposals.status} = 'pending' then 0 else 1 end`,
          desc(proposals.createdAt),
          desc(proposals.id),
        )
        .limit(50);
    },

    async get(id: string): Promise<ProposalRow | null> {
      const [row] = await db
        .select(proposalColumns)
        .from(proposals)
        .where(and(eq(proposals.userId, userId), eq(proposals.id, id)));
      return row ?? null;
    },

    /** Chốt đề xuất đang chờ. Trả `false` khi đề xuất không còn chờ (đã có người chốt trước). */
    async decide(id: string, status: 'applied' | 'rejected'): Promise<boolean> {
      const rows = await db
        .update(proposals)
        .set({ status, decidedAt: deps.now() })
        .where(
          and(eq(proposals.userId, userId), eq(proposals.id, id), eq(proposals.status, 'pending')),
        )
        .returning({ id: proposals.id });
      return rows.length > 0;
    },
  };
}

const proposalColumns = {
  id: proposals.id,
  planId: proposals.planId,
  source: proposals.source,
  diff: proposals.diff,
  validation: proposals.validation,
  status: proposals.status,
  reason: proposals.reason,
  createdAt: proposals.createdAt,
  decidedAt: proposals.decidedAt,
};
export type ProposalRow = {
  readonly id: string;
  readonly planId: string;
  readonly source: 'ai' | 'readiness' | 'rule';
  readonly diff: string;
  readonly validation: string;
  readonly status: 'pending' | 'accepted' | 'rejected' | 'applied';
  readonly reason: string | null;
  readonly createdAt: string;
  readonly decidedAt: string | null;
};
