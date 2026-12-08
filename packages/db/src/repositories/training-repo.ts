import { and, asc, between, eq } from 'drizzle-orm';
import {
  ActivityMetricsSchema,
  err,
  LocalDateSchema,
  ok,
  ProfileValueSchema,
  type ActivityRecord,
  type HealthDailyRecord,
  type LocalDate,
  type NewActivity,
  type ProfileItemRecord,
  type RepoError,
  type Result,
  type SyncSource,
  type SyncStateRecord,
} from '@run-planner/contracts';
import { parseJson, type Db, type RepoDeps } from '../client';
import { activities, healthDaily, laps, profileItems, syncState } from '../schema';

type ActivityRow = typeof activities.$inferSelect;
type LapRow = typeof laps.$inferSelect;

function toActivity(
  row: ActivityRow,
  lapRows: readonly LapRow[],
): Result<ActivityRecord, RepoError> {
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
    createdAt: row.createdAt,
    localDate: date.data,
    metrics,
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

  return {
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
      /**
       * Thêm hoặc cập nhật theo (source, sourceActivityId): đồng bộ lại không nhân đôi (T09).
       * Vòng chạy được thay toàn bộ trong cùng batch.
       */
      async upsert(a: NewActivity): Promise<Result<ActivityRecord, RepoError>> {
        const existing = await db.query.activities.findFirst({
          columns: { id: true, createdAt: true },
          where: and(
            eq(activities.userId, userId),
            eq(activities.source, a.source),
            eq(activities.sourceActivityId, a.sourceActivityId),
          ),
        });
        const id = existing?.id ?? deps.newId();
        const { laps: lapList, metrics, ...fields } = a;
        const row = {
          ...fields,
          id,
          userId,
          metrics: metrics === null ? null : JSON.stringify(metrics),
          createdAt: existing?.createdAt ?? deps.now(),
        };
        const write = existing
          ? db
              .update(activities)
              .set(row)
              .where(and(eq(activities.id, id), eq(activities.userId, userId)))
          : db.insert(activities).values(row);
        const lapRows = lapList.map((l) => ({ ...l, id: deps.newId(), activityId: id, userId }));
        const clear = db.delete(laps).where(and(eq(laps.activityId, id), eq(laps.userId, userId)));
        if (lapRows.length > 0) {
          await db.batch([write, clear, db.insert(laps).values(lapRows)]);
        } else {
          await db.batch([write, clear]);
        }
        return getActivity(id);
      },

      get: getActivity,

      /** Buổi chạy trong khoảng ngày (gồm hai đầu), không kèm vòng. */
      async listBetween(
        from: LocalDate,
        to: LocalDate,
      ): Promise<Result<ActivityRecord[], RepoError>> {
        const rows = await db.query.activities.findMany({
          where: and(eq(activities.userId, userId), between(activities.localDate, from, to)),
          orderBy: asc(activities.startAt),
        });
        const out: ActivityRecord[] = [];
        for (const row of rows) {
          const a = toActivity(row, []);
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
      async upsert(h: Omit<HealthDailyRecord, 'updatedAt'>): Promise<HealthDailyRecord> {
        const updatedAt = deps.now();
        const set = {
          restingHr: h.restingHr,
          hrvMs: h.hrvMs,
          sleepDurationS: h.sleepDurationS,
          sleepScore: h.sleepScore,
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
            source: r.source,
            updatedAt: r.updatedAt,
          });
        }
        return ok(out);
      },
    },

    syncState: {
      async get(source: SyncSource): Promise<SyncStateRecord | null> {
        const row = await db.query.syncState.findFirst({
          where: and(eq(syncState.userId, userId), eq(syncState.source, source)),
        });
        return row
          ? { source: row.source, lastSyncedAt: row.lastSyncedAt, cursor: row.cursor }
          : null;
      },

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
