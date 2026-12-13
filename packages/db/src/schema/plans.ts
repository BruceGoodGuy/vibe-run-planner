import { WORKOUT_PUSH_STATUSES } from '@run-planner/contracts';
import { sql } from 'drizzle-orm';
import {
  foreignKey,
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core';
import { userIdColumn } from './auth';
import { activities } from './training';
import { idColumn, isoTime, jsonText, localDate, meters, seconds } from './columns';

/**
 * Plan (spec mục 0): lưu `inputs_snapshot` + `inputs_hash` + `engine_version` để tính lại ra đúng
 * plan cũ (V13), và kết quả validator V01–V15. Mỗi người chỉ một plan `active`.
 */
export const plans = sqliteTable(
  'plans',
  {
    id: idColumn(),
    userId: userIdColumn(),
    kind: text('kind', { enum: ['normal', 'crazy', 'import'] }).notNull(),
    status: text('status', { enum: ['draft', 'active', 'archived'] }).notNull(),
    name: text('name').notNull(),
    raceDate: localDate('race_date'),
    engineVersion: integer('engine_version').notNull(),
    /** JSON đã chuẩn hoá (khoá sắp xếp) — đầu vào của engine. */
    inputsSnapshot: jsonText('inputs_snapshot').notNull(),
    /** SHA-256 hex của `inputs_snapshot`. */
    inputsHash: text('inputs_hash').notNull(),
    /** JSON: kết quả V01–V15 (spec §7). */
    validation: jsonText('validation').notNull(),
    createdAt: isoTime('created_at').notNull(),
    activatedAt: isoTime('activated_at'),
  },
  (t) => [
    index('plans_user_idx').on(t.userId),
    uniqueIndex('plans_id_user_uq').on(t.id, t.userId),
    uniqueIndex('plans_one_active_uq')
      .on(t.userId)
      .where(sql`${t.status} = 'active'`),
  ],
);

/** Buổi tập trong plan. `trace` theo spec §10, `criteria` theo §11.3. */
export const workouts = sqliteTable(
  'workouts',
  {
    id: idColumn(),
    planId: text('plan_id').notNull(),
    userId: userIdColumn(),
    localDate: localDate('local_date').notNull(),
    seq: integer('seq').notNull(),
    type: text('type').notNull(),
    title: text('title').notNull(),
    /** JSON: cấu trúc bài (khởi động, lặp, hồi). */
    structure: jsonText('structure').notNull(),
    plannedDistanceM: meters('planned_distance_m'),
    plannedDurationS: seconds('planned_duration_s'),
    /** JSON (spec §10). */
    trace: jsonText('trace').notNull(),
    /** JSON (spec §11.3). */
    criteria: jsonText('criteria'),
    /** ID sự kiện bên intervals.icu (T18). */
    externalEventId: text('external_event_id'),
    /** Trạng thái gửi (T18). `sending` là lượt đang giữ bài, quá hạn thì lượt sau nhận lại. */
    pushStatus: text('push_status', { enum: WORKOUT_PUSH_STATUSES }).notNull().default('pending'),
    pushAttempts: integer('push_attempts').notNull().default(0),
    pushError: text('push_error'),
    /** Lần gần nhất trạng thái gửi đổi. */
    pushAt: isoTime('push_at'),
    status: text('status', { enum: ['planned', 'done', 'skipped', 'moved'] }).notNull(),
  },
  (t) => [
    index('workouts_user_date_idx').on(t.userId, t.localDate),
    uniqueIndex('workouts_plan_seq_uq').on(t.planId, t.seq),
    foreignKey({
      columns: [t.planId, t.userId],
      foreignColumns: [plans.id, plans.userId],
    }).onDelete('cascade'),
  ],
);

/** Đề xuất chỉnh plan: không bao giờ tự áp dụng, phải qua validator và chờ duyệt (spec §11.1). */
export const proposals = sqliteTable(
  'proposals',
  {
    id: idColumn(),
    userId: userIdColumn(),
    planId: text('plan_id').notNull(),
    source: text('source', { enum: ['ai', 'readiness', 'rule'] }).notNull(),
    diff: jsonText('diff').notNull(),
    validation: jsonText('validation').notNull(),
    status: text('status', { enum: ['pending', 'accepted', 'rejected', 'applied'] }).notNull(),
    reason: text('reason'),
    createdAt: isoTime('created_at').notNull(),
    decidedAt: isoTime('decided_at'),
  },
  (t) => [
    index('proposals_user_status_idx').on(t.userId, t.status),
    foreignKey({
      columns: [t.planId, t.userId],
      foreignColumns: [plans.id, plans.userId],
    }).onDelete('cascade'),
  ],
);

/**
 * Nhận xét AI (spec §11.4): lưu prompt, output gốc và kết quả kiểm chứng từng con số.
 * Prompt có dữ liệu sức khoẻ: không log, không mã hoá thêm (D1 mã hoá khi lưu; Penn 2026-12-08).
 */
export const insights = sqliteTable(
  'insights',
  {
    id: idColumn(),
    userId: userIdColumn(),
    activityId: text('activity_id'),
    model: text('model').notNull(),
    promptVersion: text('prompt_version').notNull(),
    prompt: text('prompt').notNull(),
    rawOutput: text('raw_output').notNull(),
    /** JSON: kết quả so khớp evidence. */
    verification: jsonText('verification').notNull(),
    createdAt: isoTime('created_at').notNull(),
  },
  (t) => [
    index('insights_user_idx').on(t.userId, t.createdAt),
    foreignKey({
      columns: [t.activityId, t.userId],
      foreignColumns: [activities.id, activities.userId],
    }).onDelete('cascade'),
  ],
);

export const pushSubscriptions = sqliteTable(
  'push_subscriptions',
  {
    id: idColumn(),
    userId: userIdColumn(),
    endpoint: text('endpoint').notNull().unique(),
    p256dh: text('p256dh').notNull(),
    auth: text('auth').notNull(),
    createdAt: isoTime('created_at').notNull(),
    lastSuccessAt: isoTime('last_success_at'),
    failureCount: integer('failure_count').notNull().default(0),
  },
  (t) => [index('push_subscriptions_user_idx').on(t.userId)],
);
