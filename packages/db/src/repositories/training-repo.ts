import {
  and,
  asc,
  between,
  desc,
  eq,
  gte,
  inArray,
  isNotNull,
  lt,
  lte,
  sql,
  type SQLWrapper,
} from 'drizzle-orm';
import {
  ACTIVITY_METRICS_VERSION,
  ActivityAnalysisHistoryEntrySchema,
  ActivityMetricsSchema,
  ActivityMetricsV1Schema,
  ActivityRouteSchema,
  ActivityRpeSchema,
  err,
  LocalDateSchema,
  ok,
  ProfileValueSchema,
  type ActivityRecord,
  type ActivityAnalysisHistoryEntry,
  type ActivityMetricsV1,
  type ActivityRoute,
  type ActivitySource,
  type ActivitySummary,
  type HealthDailyRecord,
  type LocalDate,
  type NewActivity,
  type ProfileItemRecord,
  type RepoError,
  type Result,
  type SyncedActivity,
  type SyncedHealthDay,
  type SyncSource,
  type SyncStateRecord,
  type WorkoutComparisonWrite,
} from '@run-planner/contracts';
import {
  chunkRows,
  isForeignKeyViolation,
  isUniqueViolation,
  parseJson,
  runBatch,
  type Db,
  type RepoDeps,
} from '../client';
import {
  activities,
  checkins,
  healthDaily,
  laps,
  profileItems,
  syncErrors,
  syncState,
} from '../schema';
import { userPlanProfileRepo } from './plan-profile-repo';
import { workoutComparisonGuard } from './workout-comparison-repo';

type ActivityRow = typeof activities.$inferSelect;
type LapRow = typeof laps.$inferSelect;

// D1 giới hạn 2.000.000 byte mỗi dòng. Chừa phần cho các cột còn lại của activity.
// https://developers.cloudflare.com/d1/platform/limits/
const MAX_METRICS_BYTES = 1_000_000;

function metricsFitColumn(json: string): boolean {
  if (json.length * 3 <= MAX_METRICS_BYTES) return true;
  let bytes = json.length;
  for (const char of json) {
    const point = char.codePointAt(0) ?? 0;
    // Các ký tự ngoài BMP đã có hai code unit trong json.length.
    bytes += point >= 0x800 ? 2 : point >= 0x80 ? 1 : 0;
    if (bytes > MAX_METRICS_BYTES) return false;
  }
  return true;
}

function toSummary(row: ActivityRow): Result<ActivitySummary, RepoError> {
  const date = LocalDateSchema.safeParse(row.localDate);
  if (!date.success) return err('corrupt_row');
  let metrics: ActivityRecord['metrics'] = null;
  if (row.metrics !== null) {
    const m = parseJson(ActivityMetricsSchema, row.metrics);
    if (!m.ok) return m;
    metrics = m.value;
  }
  return ok({
    id: row.id,
    source: row.source,
    sourceActivityId: row.sourceActivityId,
    startAt: row.startAt,
    sport: row.sport,
    name: row.name,
    durationS: row.durationS,
    distanceM: row.distanceM,
    elevationGainM: row.elevationGainM,
    avgHr: row.avgHr,
    maxHr: row.maxHr,
    fitObjectKey: row.fitObjectKey,
    shoeId: row.shoeId,
    metricsVersion: row.metricsVersion,
    matchedWorkoutId: row.matchedWorkoutId,
    createdAt: row.createdAt,
    localDate: date.data,
    metrics,
  });
}

function parseRoute(json: string | null): Result<ActivityRoute | null, RepoError> {
  if (json === null || json === 'null') return ok(null);
  const parsed = parseJson(ActivityRouteSchema, json);
  return parsed.ok ? ok(parsed.value) : parsed;
}

function toActivity(
  row: ActivityRow,
  lapRows: readonly LapRow[],
): Result<ActivityRecord, RepoError> {
  const summary = toSummary(row);
  if (!summary.ok) return summary;
  return ok({
    ...summary.value,
    laps: lapRows
      .toSorted((a, b) => a.lapIndex - b.lapIndex)
      .map(({ lapIndex, durationS, distanceM, avgHr, maxHr, avgCadence }) => ({
        lapIndex,
        durationS,
        distanceM,
        avgHr,
        maxHr,
        avgCadence,
      })),
  });
}

/** Hồ sơ, buổi chạy, sức khoẻ, mốc đồng bộ của MỘT người dùng: mọi truy vấn lọc theo `userId`. */
export function userTrainingRepo(db: Db, deps: RepoDeps, userId: string) {
  async function getActivity(id: string): Promise<Result<ActivityRecord, RepoError>> {
    const row = await db.query.activities.findFirst({
      where: and(eq(activities.id, id), eq(activities.userId, userId)),
    });
    if (!row) return err('not_found');
    const lapRows = await db.query.laps.findMany({
      where: and(eq(laps.activityId, id), eq(laps.userId, userId)),
    });
    return toActivity(row, lapRows);
  }

  /** Một lần thử upsert; ném lỗi UNIQUE nếu lần đồng bộ khác vừa chèn cùng buổi. */
  async function upsertOnce(a: NewActivity): Promise<string> {
    const existing = await db.query.activities.findFirst({
      columns: { id: true },
      where: and(
        eq(activities.userId, userId),
        eq(activities.source, a.source),
        eq(activities.sourceActivityId, a.sourceActivityId),
      ),
    });
    const id = existing?.id ?? deps.newId();
    // Cột của nguồn đồng bộ: luôn ghi.
    const synced = {
      startAt: a.startAt,
      localDate: a.localDate,
      sport: a.sport,
      name: a.name,
      durationS: a.durationS,
      distanceM: a.distanceM,
      elevationGainM: a.elevationGainM,
      avgHr: a.avgHr,
      maxHr: a.maxHr,
      fitObjectKey: a.fitObjectKey,
    };
    // Cột do app gán: `null` khi cập nhật là giữ nguyên.
    const appOwned = {
      ...(a.shoeId === null ? {} : { shoeId: a.shoeId }),
      ...(a.metrics === null
        ? {}
        : { metrics: JSON.stringify(a.metrics), metricsVersion: a.metricsVersion }),
    };
    const write = existing
      ? db
          .update(activities)
          .set({ ...synced, ...appOwned })
          .where(and(eq(activities.id, id), eq(activities.userId, userId)))
      : db.insert(activities).values({
          ...synced,
          ...appOwned,
          id,
          userId,
          source: a.source,
          sourceActivityId: a.sourceActivityId,
          createdAt: deps.now(),
        });
    const lapRows = a.laps.map((l) => ({
      lapIndex: l.lapIndex,
      durationS: l.durationS,
      distanceM: l.distanceM,
      avgHr: l.avgHr,
      maxHr: l.maxHr,
      avgCadence: l.avgCadence,
      id: deps.newId(),
      activityId: id,
      userId,
    }));
    await runBatch(db, [
      write,
      db.delete(laps).where(and(eq(laps.activityId, id), eq(laps.userId, userId))),
      ...chunkRows(laps, lapRows).map((part) => db.insert(laps).values(part)),
    ]);
    return id;
  }

  return {
    planProfile: userPlanProfileRepo(db, deps, userId),
    profile: {
      async upsert(item: Omit<ProfileItemRecord, 'recordedAt'>): Promise<ProfileItemRecord> {
        const row = {
          userId,
          key: item.key,
          value: JSON.stringify(item.value),
          source: item.source,
          recordedAt: deps.now(),
        };
        await db
          .insert(profileItems)
          .values(row)
          .onConflictDoUpdate({
            target: [profileItems.userId, profileItems.key],
            set: { value: row.value, source: row.source, recordedAt: row.recordedAt },
          });
        return { ...item, recordedAt: row.recordedAt };
      },

      async get(key: string): Promise<Result<ProfileItemRecord | null, RepoError>> {
        const row = await db.query.profileItems.findFirst({
          where: and(eq(profileItems.userId, userId), eq(profileItems.key, key)),
        });
        if (!row) return ok(null);
        const value = parseJson(ProfileValueSchema, row.value);
        if (!value.ok) return value;
        return ok({
          key: row.key,
          value: value.value,
          source: row.source,
          recordedAt: row.recordedAt,
        });
      },

      async remove(key: string): Promise<Result<void, RepoError>> {
        const res = await db
          .delete(profileItems)
          .where(and(eq(profileItems.userId, userId), eq(profileItems.key, key)))
          .returning({ key: profileItems.key });
        return res.length === 1 ? ok(undefined) : err('not_found');
      },
    },

    activities: {
      async getFitObjectKey(
        source: ActivitySource,
        sourceActivityId: string,
      ): Promise<string | null> {
        const row = await db.query.activities.findFirst({
          columns: { fitObjectKey: true },
          where: and(
            eq(activities.userId, userId),
            eq(activities.source, source),
            eq(activities.sourceActivityId, sourceActivityId),
          ),
        });
        return row?.fitObjectKey ?? null;
      },

      /** Chỉ nhập activity mới hoặc bổ sung file gốc. Giữ các chỉnh sửa và vòng đã xử lý. */
      async importFromSync({ route, ...activity }: SyncedActivity): Promise<void> {
        const routeJson = route ? JSON.stringify(route) : null;
        await db
          .insert(activities)
          .values({
            ...activity,
            route: routeJson,
            id: deps.newId(),
            userId,
            createdAt: deps.now(),
          })
          .onConflictDoUpdate({
            target: [activities.userId, activities.source, activities.sourceActivityId],
            set: {
              fitObjectKey: sql`coalesce(${activities.fitObjectKey}, ${activity.fitObjectKey})`,
              // Đã xoá thì cột giữ chuỗi 'null' (khác NULL), nên đồng bộ lại không thêm lại (T67).
              route: sql`coalesce(${activities.route}, ${routeJson})`,
            },
          });
      },

      /** Đường chạy của một buổi (T67). Chưa có hoặc đã xoá thì `null`. */
      async getRoute(id: string): Promise<Result<ActivityRoute | null, RepoError>> {
        const row = await db.query.activities.findFirst({
          columns: { route: true },
          where: and(eq(activities.id, id), eq(activities.userId, userId)),
        });
        if (!row) return err('not_found');
        return parseRoute(row.route);
      },

      /** Xoá đường chạy, giữ dấu đã xoá để đồng bộ lại không ghi lại (T67). */
      async deleteRoute(id: string): Promise<Result<void, RepoError>> {
        const rows = await db
          .update(activities)
          .set({ route: 'null' })
          .where(and(eq(activities.id, id), eq(activities.userId, userId)))
          .returning({ id: activities.id });
        return rows.length === 1 ? ok(undefined) : err('not_found');
      },

      /**
       * Lịch sử chạy (T67): mới nhất trước, `limit` buổi bắt đầu trước `before` (giờ ISO). Kèm
       * đường chạy để vẽ hình thu nhỏ.
       */
      async listRecent(
        before: string | undefined,
        limit: number,
      ): Promise<
        Result<(ActivitySummary & { route: ActivityRoute | null; rpe: number | null })[], RepoError>
      > {
        const rows = await db.query.activities.findMany({
          where: and(
            eq(activities.userId, userId),
            before === undefined ? undefined : lt(activities.startAt, before),
          ),
          orderBy: [desc(activities.startAt), desc(activities.id)],
          limit,
        });
        // RPE mới nhất của từng buổi (T70): để bộ chọn buổi hết sức báo trước buổi nào
        // không dùng làm HRmax được (spec §2.2: RPE dưới 9 thì xác nhận không thay được).
        const rpeById = new Map<string, number>();
        if (rows.length > 0) {
          const rated = await db
            .select({ activityId: checkins.activityId, rpe: checkins.rpe })
            .from(checkins)
            .where(
              and(
                eq(checkins.userId, userId),
                inArray(
                  checkins.activityId,
                  rows.map((row) => row.id),
                ),
                isNotNull(checkins.rpe),
              ),
            )
            .orderBy(desc(checkins.createdAt), desc(checkins.id));
          for (const { activityId, rpe } of rated) {
            if (activityId !== null && rpe !== null && !rpeById.has(activityId)) {
              rpeById.set(activityId, rpe);
            }
          }
        }
        const out: (ActivitySummary & { route: ActivityRoute | null; rpe: number | null })[] = [];
        for (const row of rows) {
          const summary = toSummary(row);
          if (!summary.ok) return summary;
          const route = parseRoute(row.route);
          if (!route.ok) return route;
          out.push({ ...summary.value, route: route.value, rpe: rpeById.get(row.id) ?? null });
        }
        return ok(out);
      },

      /**
       * Thêm hoặc cập nhật theo (source, sourceActivityId): đồng bộ lại không nhân đôi (T09).
       * Vòng chạy được thay toàn bộ trong cùng batch. Hai lần đồng bộ chạy song song: lần chèn
       * sau gặp UNIQUE thì thử lại một lần theo nhánh cập nhật. `shoeId` không thuộc người dùng
       * này (FK ghép theo user) thì `not_found`.
       */
      async upsert(a: NewActivity): Promise<Result<ActivityRecord, RepoError>> {
        let id: string;
        try {
          try {
            id = await upsertOnce(a);
          } catch (e) {
            if (!isUniqueViolation(e)) throw e;
            id = await upsertOnce(a);
          }
        } catch (e) {
          if (isForeignKeyViolation(e)) return err('not_found');
          throw e;
        }
        return getActivity(id);
      },

      get: getActivity,

      async latestRpe(id: string, asOf: string): Promise<Result<number | undefined, RepoError>> {
        const row = await db.query.checkins.findFirst({
          columns: { rpe: true },
          where: and(
            eq(checkins.userId, userId),
            eq(checkins.activityId, id),
            isNotNull(checkins.rpe),
            lte(checkins.createdAt, asOf),
          ),
          // Cùng thời điểm: dòng ghi sau thắng (rowid tăng dần), không theo id ngẫu nhiên.
          orderBy: [desc(checkins.createdAt), desc(sql`${checkins}.rowid`)],
        });
        if (!row) return ok(undefined);
        const parsed = ActivityRpeSchema.safeParse(row.rpe);
        return parsed.success ? ok(parsed.data) : err('corrupt_row');
      },

      /** Chỉ đọc split km từ snapshot V1 đã lưu. Không cần truy vấn bảng lap lịch sử. */
      async listPaceSegments(
        from: LocalDate,
        before: LocalDate,
      ): Promise<Result<ActivityAnalysisHistoryEntry[], RepoError>> {
        const rows = await db.query.activities.findMany({
          columns: { id: true, localDate: true },
          extras: {
            splits: sql<string | null>`case when ${activities.metrics} is null then null
              when not json_valid(${activities.metrics}) then 'null'
              when json_extract(${activities.metrics}, '$.kind') = 'activity_analysis'
                and json_extract(${activities.metrics}, '$.version') = ${ACTIVITY_METRICS_VERSION}
              then coalesce(json_extract(${activities.metrics}, '$.kmSplits'), 'null')
              end`.as('analysis_splits'),
          },
          where: and(
            eq(activities.userId, userId),
            gte(activities.localDate, from),
            lt(activities.localDate, before),
            eq(activities.metricsVersion, ACTIVITY_METRICS_VERSION),
          ),
          orderBy: [asc(activities.localDate), asc(activities.id)],
        });
        const out: ActivityAnalysisHistoryEntry[] = [];
        for (const row of rows) {
          if (row.splits === null) continue;
          const parsed = parseJson(ActivityAnalysisHistoryEntrySchema.shape.kmSplits, row.splits);
          if (!parsed.ok) return parsed;
          if (!parsed.value.length) continue;
          const date = LocalDateSchema.safeParse(row.localDate);
          if (!date.success) return err('corrupt_row');
          out.push({ activityId: row.id, localDate: date.data, kmSplits: parsed.value });
        }
        return ok(out);
      },

      async saveMetrics(
        id: string,
        metrics: ActivityMetricsV1,
        comparison: WorkoutComparisonWrite,
      ): Promise<Result<void, RepoError | 'metrics_too_large' | 'comparison_changed'>> {
        const parsed = ActivityMetricsV1Schema.safeParse(metrics);
        if (!parsed.success) return err('corrupt_row');
        const snapshot = parsed.data.workoutComparison;
        if (snapshot?.status === 'matched' && snapshot.workout.id !== comparison.matchedWorkoutId)
          return err('corrupt_row');
        const json = JSON.stringify(parsed.data);
        if (!metricsFitColumn(json)) return err('metrics_too_large');
        const rows = await db
          .update(activities)
          .set({
            metrics: json,
            metricsVersion: parsed.data.version,
            matchedWorkoutId: comparison.matchedWorkoutId,
          })
          .where(
            and(
              eq(activities.id, id),
              eq(activities.userId, userId),
              workoutComparisonGuard(db, userId, id, comparison),
            ),
          )
          .returning({ id: activities.id });
        return rows.length === 1 ? ok(undefined) : err('comparison_changed');
      },

      /** Buổi chạy trong khoảng ngày (gồm hai đầu), không kèm vòng. */
      async listBetween(
        from: LocalDate,
        to: LocalDate,
      ): Promise<Result<ActivitySummary[], RepoError>> {
        const rows = await db.query.activities.findMany({
          where: and(eq(activities.userId, userId), between(activities.localDate, from, to)),
          orderBy: asc(activities.startAt),
        });
        const out: ActivitySummary[] = [];
        for (const row of rows) {
          const a = toSummary(row);
          if (!a.ok) return a;
          out.push(a.value);
        }
        return ok(out);
      },

      async remove(id: string): Promise<Result<void, RepoError>> {
        const res = await db
          .delete(activities)
          .where(and(eq(activities.id, id), eq(activities.userId, userId)))
          .returning({ id: activities.id });
        return res.length === 1 ? ok(undefined) : err('not_found');
      },
    },

    healthDaily: {
      /** Lượt cũ có thể bổ sung ô trống. Lượt mới ưu tiên số đo đến từ nguồn nếu có. */
      async mergeFromSync(day: SyncedHealthDay, observedAt: string): Promise<void> {
        const { restingHr, hrvMs, sleepDurationS, sleepScore } = day;
        const vo2max = day.vo2max ?? null;
        if ([restingHr, hrvMs, sleepDurationS, sleepScore, vo2max].every((value) => value === null))
          return;
        const newer = lte(healthDaily.updatedAt, observedAt);
        const merge = (incoming: number | null, current: SQLWrapper) => sql`
          case when ${newer} then coalesce(${incoming}, ${current})
          else coalesce(${current}, ${incoming}) end
        `;
        await db
          .insert(healthDaily)
          .values({ ...day, vo2max, userId, source: 'garmin', updatedAt: observedAt })
          .onConflictDoUpdate({
            target: [healthDaily.userId, healthDaily.localDate],
            set: {
              restingHr: merge(restingHr, healthDaily.restingHr),
              hrvMs: merge(hrvMs, healthDaily.hrvMs),
              sleepDurationS: merge(sleepDurationS, healthDaily.sleepDurationS),
              sleepScore: merge(sleepScore, healthDaily.sleepScore),
              vo2max: merge(vo2max, healthDaily.vo2max),
              updatedAt: sql`max(${healthDaily.updatedAt}, ${observedAt})`,
            },
            setWhere: eq(healthDaily.source, 'garmin'),
          });
      },

      async upsert(h: Omit<HealthDailyRecord, 'updatedAt'>): Promise<HealthDailyRecord> {
        const updatedAt = deps.now();
        const set = {
          restingHr: h.restingHr,
          hrvMs: h.hrvMs,
          sleepDurationS: h.sleepDurationS,
          sleepScore: h.sleepScore,
          vo2max: h.vo2max ?? null,
          source: h.source,
          updatedAt,
        };
        await db
          .insert(healthDaily)
          .values({ ...set, userId, localDate: h.localDate })
          .onConflictDoUpdate({ target: [healthDaily.userId, healthDaily.localDate], set });
        return { ...h, updatedAt };
      },

      async listBetween(
        from: LocalDate,
        to: LocalDate,
      ): Promise<Result<HealthDailyRecord[], RepoError>> {
        const rows = await db.query.healthDaily.findMany({
          where: and(eq(healthDaily.userId, userId), between(healthDaily.localDate, from, to)),
          orderBy: asc(healthDaily.localDate),
        });
        const out: HealthDailyRecord[] = [];
        for (const r of rows) {
          const date = LocalDateSchema.safeParse(r.localDate);
          if (!date.success) return err('corrupt_row');
          out.push({
            localDate: date.data,
            restingHr: r.restingHr,
            hrvMs: r.hrvMs,
            sleepDurationS: r.sleepDurationS,
            sleepScore: r.sleepScore,
            vo2max: r.vo2max,
            source: r.source,
            updatedAt: r.updatedAt,
          });
        }
        return ok(out);
      },
    },

    syncState: {
      /** Ghi mốc sau khi toàn bộ lượt sync thành công. Lượt cũ không thể lùi mốc. */
      async advance(source: SyncSource, through: string): Promise<void> {
        await db.batch([
          db
            .insert(syncState)
            .values({ userId, source, lastSyncedAt: through, cursor: null })
            .onConflictDoUpdate({
              target: [syncState.userId, syncState.source],
              set: { lastSyncedAt: through, cursor: null },
              setWhere: lt(syncState.lastSyncedAt, through),
            }),
          // Lượt thành công xoá lỗi cũ (T62).
          db
            .delete(syncErrors)
            .where(and(eq(syncErrors.userId, userId), eq(syncErrors.source, source))),
        ]);
      },

      /** Lưu mã lỗi của lượt đồng bộ vừa hỏng (T62); chỉ giữ lỗi gần nhất. */
      async fail(source: SyncSource, code: string, at: string): Promise<void> {
        await db
          .insert(syncErrors)
          .values({ userId, source, code, failedAt: at })
          .onConflictDoUpdate({
            target: [syncErrors.userId, syncErrors.source],
            set: { code, failedAt: at },
          });
      },

      async lastError(source: SyncSource): Promise<{ code: string; failedAt: string } | null> {
        const row = await db.query.syncErrors.findFirst({
          where: and(eq(syncErrors.userId, userId), eq(syncErrors.source, source)),
        });
        return row ? { code: row.code, failedAt: row.failedAt } : null;
      },

      async get(source: SyncSource): Promise<SyncStateRecord | null> {
        const row = await db.query.syncState.findFirst({
          where: and(eq(syncState.userId, userId), eq(syncState.source, source)),
        });
        return row
          ? { source: row.source, lastSyncedAt: row.lastSyncedAt, cursor: row.cursor }
          : null;
      },

      /** Tương thích T08. Đồng bộ theo lịch dùng `advance` sau khi ghi đủ cả lượt. */
      async set(source: SyncSource, cursor: string | null): Promise<SyncStateRecord> {
        const row = { userId, source, lastSyncedAt: deps.now(), cursor };
        await db
          .insert(syncState)
          .values(row)
          .onConflictDoUpdate({
            target: [syncState.userId, syncState.source],
            set: { lastSyncedAt: row.lastSyncedAt, cursor },
          });
        return { source, lastSyncedAt: row.lastSyncedAt, cursor };
      },
    },
  };
}
