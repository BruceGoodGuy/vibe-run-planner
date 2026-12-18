import {
  err,
  ok,
  PLAN_PAGE_SIZE,
  PlanSummarySchema,
  StoredPlanDataSchema,
  type ActivePlanRef,
  type PlanSummary,
} from '@run-planner/contracts';
import {
  and,
  asc,
  desc,
  eq,
  exists,
  gt,
  gte,
  isNotNull,
  lt,
  ne,
  notExists,
  or,
  sql,
} from 'drizzle-orm';
import { isUniqueViolation, parseJson, type Db, type RepoDeps } from '../client';
import { plans, workouts } from '../schema';
import { planSourceRevision } from './plan-source-revision';

/** Số bài mỗi câu INSERT khi lưu plan. */
const SAVE_CHUNK = 25;

type WorkoutWrite = Pick<
  typeof workouts.$inferInsert,
  | 'localDate'
  | 'seq'
  | 'type'
  | 'title'
  | 'structure'
  | 'trace'
  | 'criteria'
  | 'plannedDistanceM'
  | 'plannedDurationS'
>;

type DraftWrite = Pick<
  typeof plans.$inferInsert,
  | 'id'
  | 'kind'
  | 'name'
  | 'raceDate'
  | 'engineVersion'
  | 'inputsSnapshot'
  | 'inputsHash'
  | 'validation'
>;

/** Nội dung và nguồn dữ liệu đã kiểm. Câu ghi chỉ chạy khi D1 còn đúng như vậy. */
type Expected = {
  readonly id: string;
  readonly inputsHash: string;
  readonly snapshot: string;
  readonly stored: string;
  readonly projection: string;
  readonly sourceRevision: string;
  readonly checkedOn: string;
};
type Activation = Expected & { readonly expectedActive: ActivePlanRef | null };
type Update = {
  readonly expected: Expected & { readonly status: 'draft' | 'active' };
  readonly row: Pick<DraftWrite, 'inputsSnapshot' | 'inputsHash' | 'validation'>;
  /** Chỉ các bài có nội dung đổi, tìm theo `seq`. */
  readonly items: readonly WorkoutWrite[];
};

const jsonField = (path: string) =>
  sql`case when json_valid(${plans.validation}) then json_extract(${plans.validation}, ${path}) end`;

const summary = {
  id: plans.id,
  name: plans.name,
  kind: plans.kind,
  status: plans.status,
  startDate: jsonField('$.startDate').as('start_date'),
  revision: jsonField('$.revision').as('revision'),
  raceDate: plans.raceDate,
  distanceM: jsonField('$.plan.race.distanceM').as('distance_m'),
  weeks: sql`case when json_valid(${plans.validation}) then json_array_length(${plans.validation}, '$.plan.weeks') end`,
  createdAt: plans.createdAt,
};

function workoutProjection(userId: string, planId: string) {
  return sql<string>`(select json_group_array(
      json_array(seq, local_date, type, title, structure, planned_distance_m, planned_duration_s, trace)
      order by seq)
    from workouts where user_id = ${userId} and plan_id = ${planId})`;
}

export function userPlanRepo(db: Db, deps: RepoDeps, userId: string) {
  const owned = eq(plans.userId, userId);
  const active = and(owned, eq(plans.status, 'active'));
  const unchanged = (expected: Expected, status: 'draft' | 'active') =>
    and(
      owned,
      eq(plans.id, expected.id),
      eq(plans.status, status),
      eq(plans.inputsHash, expected.inputsHash),
      eq(plans.inputsSnapshot, expected.snapshot),
      eq(plans.validation, expected.stored),
      sql`${workoutProjection(userId, expected.id)} = ${expected.projection}`,
      sql`${planSourceRevision(userId, expected.checkedOn)} = ${expected.sourceRevision}`,
    );
  const activeSummary = () => db.select(summary).from(plans).where(active).limit(1);

  return {
    /**
     * Xoá plan bản nháp hoặc lưu trữ cùng bài tập của nó (FK cascade, T73). Plan đang áp dụng
     * không xoá được: bài đã gửi lên intervals.icu sẽ thành bài mồ côi.
     */
    async remove(id: string, today: string) {
      // Bài từ hôm nay có thể còn trên intervals.icu: chờ lượt gửi gỡ xong rồi mới xoá (T73).
      const onIntervals = db
        .select({ id: workouts.id })
        .from(workouts)
        .where(
          and(
            eq(workouts.userId, userId),
            eq(workouts.planId, id),
            gte(workouts.localDate, today),
            or(isNotNull(workouts.externalEventId), gt(workouts.pushAttempts, 0)),
          ),
        );
      const deleted = await db
        .delete(plans)
        .where(and(owned, eq(plans.id, id), ne(plans.status, 'active'), notExists(onIntervals)))
        .returning({ id: plans.id });
      if (deleted.length > 0) return ok(undefined);
      const [left] = await db
        .select({ status: plans.status })
        .from(plans)
        .where(and(owned, eq(plans.id, id)))
        .limit(1);
      if (!left) return err('not_found' as const);
      return err(left.status === 'active' ? ('plan_active' as const) : ('plan_pushing' as const));
    },

    /** Huỷ plan đang áp dụng: chuyển sang Lưu trữ. Lượt gửi kế tiếp gỡ bài từ hôm nay (T73). */
    async cancel(id: string) {
      const archived = await db
        .update(plans)
        .set({ status: 'archived' })
        .where(and(active, eq(plans.id, id)))
        .returning({ id: plans.id });
      if (archived.length > 0) return ok(undefined);
      const [left] = await db
        .select({ id: plans.id })
        .from(plans)
        .where(and(owned, eq(plans.id, id)))
        .limit(1);
      return err(left ? ('plan_conflict' as const) : ('not_found' as const));
    },

    async sourceRevision(checkedOn: string) {
      const [row] = await db
        .select({ revision: planSourceRevision(userId, checkedOn) })
        .from(sql`(select 1)`);
      return row?.revision ?? '';
    },

    async list(cursor: string | undefined) {
      const [after] = cursor
        ? await db
            .select({ id: plans.id, createdAt: plans.createdAt })
            .from(plans)
            .where(and(owned, eq(plans.id, cursor)))
        : [];
      const page =
        cursor && !after
          ? sql`0`
          : after
            ? or(
                lt(plans.createdAt, after.createdAt),
                and(eq(plans.createdAt, after.createdAt), lt(plans.id, after.id)),
              )
            : undefined;
      const [activeRows, rows] = await db.batch([
        activeSummary(),
        db
          .select(summary)
          .from(plans)
          .where(and(owned, ne(plans.status, 'active'), page))
          .orderBy(desc(plans.createdAt), desc(plans.id))
          .limit(PLAN_PAGE_SIZE + 1),
      ]);
      const items: PlanSummary[] = [];
      const current = activeRows[0] ? PlanSummarySchema.safeParse(activeRows[0]) : null;
      if (current && !current.success) return err('corrupt_row' as const);
      for (const row of rows.slice(0, PLAN_PAGE_SIZE)) {
        const parsed = PlanSummarySchema.safeParse(row);
        if (!parsed.success) return err('corrupt_row' as const);
        items.push(parsed.data);
      }
      return ok({
        active: current?.data ?? null,
        items,
        nextCursor: rows.length > PLAN_PAGE_SIZE ? (items.at(-1)?.id ?? null) : null,
      });
    },

    async get(id: string) {
      const [matches, activeRows, items] = await db.batch([
        db
          .select({ row: plans, projection: workoutProjection(userId, id) })
          .from(plans)
          .where(and(owned, eq(plans.id, id)))
          .limit(1),
        activeSummary(),
        db
          .select({ id: workouts.id, seq: workouts.seq, date: workouts.localDate })
          .from(workouts)
          .where(and(eq(workouts.userId, userId), eq(workouts.planId, id)))
          .orderBy(asc(workouts.localDate), asc(workouts.seq)),
      ]);
      const match = matches[0];
      if (!match) return err('not_found' as const);
      const { row, projection } = match;
      const data = parseJson(StoredPlanDataSchema, row.validation);
      const current = activeRows[0] ? PlanSummarySchema.safeParse(activeRows[0]) : null;
      if (
        !data.ok ||
        data.value.kind !== row.kind ||
        data.value.request.name !== row.name ||
        data.value.plan.engineVersion !== row.engineVersion ||
        data.value.plan.race.date !== row.raceDate ||
        (current && !current.success)
      )
        return err('corrupt_row' as const);
      return ok({ row, data: data.value, active: current?.data ?? null, projection, items });
    },

    async save(
      row: DraftWrite,
      items: readonly WorkoutWrite[],
      sourceRevision: string,
      checkedOn: string,
    ) {
      const parent = db
        .insert(plans)
        .select(
          db
            .select({
              id: sql`${row.id}`.as('id'),
              userId: sql`${userId}`.as('userId'),
              kind: sql`${row.kind}`.as('kind'),
              status: sql`'draft'`.as('status'),
              name: sql`${row.name}`.as('name'),
              raceDate: sql`${row.raceDate}`.as('raceDate'),
              engineVersion: sql`${row.engineVersion}`.as('engineVersion'),
              inputsSnapshot: sql`${row.inputsSnapshot}`.as('inputsSnapshot'),
              inputsHash: sql`${row.inputsHash}`.as('inputsHash'),
              validation: sql`${row.validation}`.as('validation'),
              createdAt: sql`${deps.now()}`.as('createdAt'),
              activatedAt: sql`null`.as('activatedAt'),
            })
            .from(sql`(select 1)`)
            .where(sql`${planSourceRevision(userId, checkedOn)} = ${sourceRevision}`),
        )
        .returning({ id: plans.id });
      // changes() là số hàng của câu trước trong cùng batch. Khi INSERT cha ghi 0
      // hàng, mọi nhóm bài ghi 0 hàng. Lỗi ở bất kỳ câu nào rollback toàn bộ.
      // Mỗi nhóm đi trong một tham số JSON nên không vướng trần 100 tham số của D1.
      const groups = Array.from({ length: Math.ceil(items.length / SAVE_CHUNK) }, (_, i) =>
        items.slice(i * SAVE_CHUNK, (i + 1) * SAVE_CHUNK),
      );
      const children = groups.map((chunk) => {
        const values = chunk.map((item) => ({ ...item, id: deps.newId() }));
        return db.insert(workouts).select(
          db
            .select({
              id: sql`value ->> '$.id'`.as('id'),
              planId: sql`${row.id}`.as('planId'),
              userId: sql`${userId}`.as('userId'),
              localDate: sql`value ->> '$.localDate'`.as('localDate'),
              seq: sql`value ->> '$.seq'`.as('seq'),
              type: sql`value ->> '$.type'`.as('type'),
              title: sql`value ->> '$.title'`.as('title'),
              structure: sql`value ->> '$.structure'`.as('structure'),
              plannedDistanceM: sql`value ->> '$.plannedDistanceM'`.as('plannedDistanceM'),
              plannedDurationS: sql`value ->> '$.plannedDurationS'`.as('plannedDurationS'),
              trace: sql`value ->> '$.trace'`.as('trace'),
              criteria: sql`value ->> '$.criteria'`.as('criteria'),
              externalEventId: sql`null`.as('externalEventId'),
              pushStatus: sql`'pending'`.as('pushStatus'),
              pushAttempts: sql`0`.as('pushAttempts'),
              pushError: sql`null`.as('pushError'),
              pushAt: sql`null`.as('pushAt'),
              status: sql`'planned'`.as('status'),
            })
            .from(sql`json_each(${JSON.stringify(values)})`)
            .where(sql`changes() > 0`),
        );
      });
      try {
        const [inserted] = await db.batch([parent, ...children]);
        return inserted.length === 1 ? ok(undefined) : err('plan_inputs_changed' as const);
      } catch (error) {
        if (isUniqueViolation(error)) return err('plan_conflict' as const);
        throw error;
      }
    },

    /** Lưu lịch đã sửa. ID, trạng thái và liên kết ngoài của từng bài giữ nguyên. */
    async update({ expected, row, items }: Update) {
      const parent = db
        .update(plans)
        .set(row)
        .where(unchanged(expected, expected.status))
        .returning({ id: plans.id });
      const values = JSON.stringify(items);
      const field = (name: keyof WorkoutWrite) =>
        sql`(select value ->> ${'$.' + name} from json_each(${values})
          where value ->> '$.seq' = ${workouts.seq})`;
      // Như `save`: câu sau chỉ ghi khi câu đầu của chính batch này đã đổi đúng plan.
      const children = db
        .update(workouts)
        .set({
          localDate: field('localDate'),
          type: field('type'),
          title: field('title'),
          structure: field('structure'),
          trace: field('trace'),
          criteria: field('criteria'),
          plannedDistanceM: field('plannedDistanceM'),
          plannedDurationS: field('plannedDurationS'),
          // Bài đổi thì gửi lại. Lượt đang gửi tự thấy nội dung đã khác khi ghi kết quả.
          pushStatus: sql`case ${workouts.pushStatus} when 'sending' then 'sending' else 'pending' end`,
          // Giữ lại một lần thử làm dấu: lần đó có thể đã tạo sự kiện mà mất phản hồi.
          pushAttempts: sql`min(${workouts.pushAttempts}, 1)`,
          pushError: null,
        })
        .where(
          and(
            eq(workouts.userId, userId),
            eq(workouts.planId, expected.id),
            sql`${workouts.seq} in (select value ->> '$.seq' from json_each(${values}))`,
            sql`changes() = 1`,
          ),
        );
      const [updated] = await db.batch([parent, children]);
      return updated.length === 1;
    },

    async activate(input: Activation) {
      const target = and(owned, eq(plans.id, input.id), eq(plans.status, 'draft'));
      const ready = unchanged(input, 'draft');
      const current = db.select({ id: plans.id }).from(plans).where(active);
      const apply = (condition: typeof ready) =>
        db
          .update(plans)
          .set({ status: 'active', activatedAt: deps.now() })
          .where(condition)
          .returning({ id: plans.id });

      if (!input.expectedActive) {
        const rows = await apply(and(ready, notExists(current)));
        return rows.length === 1;
      }

      const archive = db
        .update(plans)
        .set({ status: 'archived' })
        .where(
          and(
            active,
            eq(plans.id, input.expectedActive.id),
            sql`${jsonField('$.revision')} = ${input.expectedActive.revision}`,
            exists(db.select({ id: plans.id }).from(plans).where(ready)),
          ),
        );
      // Câu đầu chỉ lưu trữ khi cả plan đích lẫn dữ liệu nguồn còn nguyên.
      // Câu sau chỉ kích hoạt khi chính batch này đã lưu trữ đúng plan cũ.
      const [, activated] = await db.batch([archive, apply(and(target, sql`changes() = 1`))]);
      return activated.length === 1;
    },
  };
}
