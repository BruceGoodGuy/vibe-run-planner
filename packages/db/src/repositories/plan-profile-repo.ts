import {
  LocalDateSchema,
  PlanProfileItemsSchema,
  ProfileEffortConfirmationSchema,
  ProfileFactsSchema,
  ProfileHrMaxMeasurementSchema,
  type IsoTimestamp,
  type LocalDate,
  type PlanProfileItems,
  type ProfileEffortConfirmation,
  type ProfileFacts,
} from '@run-planner/contracts';
import { alias } from 'drizzle-orm/sqlite-core';
import { and, between, desc, eq, inArray, isNotNull, lte, notExists, or, sql } from 'drizzle-orm';
import type { ZodType } from 'zod';
import { parseJson, runBatch, type Db, type RepoDeps } from '../client';
import { activities, checkins, healthDaily, profileItems, syncState } from '../schema';
import { planSourceRevision } from './plan-source-revision';

const itemSchemas = PlanProfileItemsSchema.shape;
const itemKeys = Object.keys(itemSchemas) as (keyof PlanProfileItems)[];
const effortKey = (activityId: string) => `effort:${activityId}`;

export const runSport = inArray(sql`lower(${activities.sport})`, [
  'running',
  'run',
  'trail_run',
  'trailrun',
  'trail_running',
  'treadmill_running',
  'virtualrun',
]);

export function userPlanProfileRepo(db: Db, deps: RepoDeps, userId: string) {
  const ownedItem = eq(profileItems.userId, userId);
  const ownedRun = and(eq(activities.userId, userId), runSport);
  const itemsQuery = () =>
    db
      .select({ key: profileItems.key, value: profileItems.value })
      .from(profileItems)
      .where(and(ownedItem, inArray(profileItems.key, itemKeys)));

  function parseItems(rows: readonly { key: string; value: string }[]) {
    const values = new Map(rows.map(({ key, value }) => [key, value]));
    const items: Record<string, unknown> = {};
    for (const key of itemKeys) {
      const raw = values.get(key);
      if (raw === undefined) continue;
      const schema: ZodType<unknown> = itemSchemas[key];
      const item = parseJson(schema, raw);
      if (item.ok) items[key] = item.value;
    }
    return PlanProfileItemsSchema.parse(items);
  }

  function upsert(key: string, value: unknown, source: 'user' | 'garmin', recordedAt: string) {
    const set = { value: JSON.stringify(value), source, recordedAt };
    return db
      .insert(profileItems)
      .values({ userId, key, ...set })
      .onConflictDoUpdate({ target: [profileItems.userId, profileItems.key], set });
  }

  return {
    async readItems(): Promise<PlanProfileItems> {
      return parseItems(await itemsQuery());
    },

    async saveItems(
      items: PlanProfileItems,
      source: 'user' | 'garmin',
      effort?: ProfileEffortConfirmation,
    ): Promise<void> {
      const recordedAt = deps.now();
      const parsed = PlanProfileItemsSchema.parse(items);
      const writes = itemKeys.flatMap((key) =>
        parsed[key] === undefined ? [] : [upsert(key, parsed[key], source, recordedAt)],
      );
      // So với race trước trong cùng batch. Bản ghi race lỗi cũng không giữ lại nhiệt cũ.
      const race = parsed.race;
      const previous = alias(profileItems, 'previous_race');
      const unchangedRace =
        race &&
        db
          .select({ key: previous.key })
          .from(previous)
          .where(
            and(
              eq(previous.userId, userId),
              eq(previous.key, 'race'),
              sql`case when json_valid(${previous.value}) then
            json_extract(${previous.value}, '$.date') = ${race.date} and
            json_extract(${previous.value}, '$.startTime') = ${race.startTime} and
            json_extract(${previous.value}, '$.distanceM') = ${race.distanceM} and
            json_extract(${previous.value}, '$.elevationGainM') = ${race.elevationGainM}
            else 0 end`,
            ),
          );
      await runBatch(db, [
        ...(unchangedRace
          ? [
              db
                .delete(profileItems)
                .where(
                  and(ownedItem, eq(profileItems.key, 'raceTemperature'), notExists(unchangedRace)),
                ),
            ]
          : []),
        ...writes,
        ...(effort
          ? [
              upsert(
                effortKey(effort.activityId),
                ProfileEffortConfirmationSchema.parse(effort),
                'user',
                recordedAt,
              ),
            ]
          : []),
      ]);
    },

    async resolveEffortActivityId(id: string, now: IsoTimestamp): Promise<string | undefined> {
      const [row] = await db
        .select({ id: activities.id })
        .from(activities)
        .where(
          and(
            ownedRun,
            lte(activities.startAt, now),
            or(
              eq(activities.id, id),
              and(eq(activities.source, 'garmin'), eq(activities.sourceActivityId, id)),
            ),
          ),
        )
        .orderBy(desc(eq(activities.id, id)))
        .limit(1);
      return row?.id;
    },

    async readTraining(
      hrFrom: LocalDate,
      historyFrom: LocalDate,
      today: LocalDate,
      now: IsoTimestamp,
      plan: 'items' | 'guarded' | undefined = undefined,
    ) {
      const effort = alias(profileItems, 'effort');
      const latestRpe = db
        .select({ rpe: checkins.rpe })
        .from(checkins)
        .where(
          and(
            eq(checkins.userId, userId),
            eq(checkins.activityId, activities.id),
            isNotNull(checkins.rpe),
            lte(checkins.createdAt, now),
          ),
        )
        .orderBy(desc(checkins.createdAt), desc(checkins.id))
        .limit(1);
      const checkpoints = db
        .select({ syncedAt: syncState.lastSyncedAt })
        .from(syncState)
        .where(
          and(
            eq(syncState.userId, userId),
            inArray(syncState.source, ['garmin', 'intervals_icu']),
            lte(syncState.lastSyncedAt, now),
          ),
        )
        .orderBy(desc(syncState.lastSyncedAt))
        .limit(1);
      const runs = db
        .select({
          id: activities.id,
          source: activities.source,
          date: activities.localDate,
          distanceM: activities.distanceM,
          maxHr: activities.maxHr,
          rpe: sql<number | null>`(${latestRpe})`,
          confirmation: effort.value,
        })
        .from(activities)
        .leftJoin(
          effort,
          and(eq(effort.userId, userId), eq(effort.key, sql`'effort:' || ${activities.id}`)),
        )
        .where(
          and(
            ownedRun,
            between(activities.localDate, hrFrom, today),
            lte(activities.startAt, now),
            or(isNotNull(activities.maxHr), between(activities.localDate, historyFrom, today)),
          ),
        );
      const health = db
        .select({
          measuredOn: healthDaily.localDate,
          restingHr: healthDaily.restingHr,
          hrvMs: healthDaily.hrvMs,
          durationS: healthDaily.sleepDurationS,
          score: healthDaily.sleepScore,
        })
        .from(healthDaily)
        .where(
          and(
            eq(healthDaily.userId, userId),
            eq(healthDaily.source, 'garmin'),
            lte(healthDaily.localDate, today),
          ),
        )
        .orderBy(desc(healthDaily.localDate));
      const queries = [checkpoints, runs, health] as const;
      const revisionQuery = db
        .select({ revision: planSourceRevision(userId, today) })
        .from(sql`(select 1)`);
      // Phải đọc V01 và điều kiện CAS từ cùng snapshot D1. Phân tích sau buổi
      // chạy chỉ cần nguồn tập, còn màn hồ sơ cần thêm các mục do Penn xác nhận.
      const [syncRows, runRows, healthRows, itemRows, revisionRows] =
        plan === 'guarded'
          ? await db.batch([...queries, itemsQuery(), revisionQuery])
          : plan === 'items'
            ? await db.batch([...queries, itemsQuery()])
            : await db.batch([...queries]);

      const historyRuns: { date: LocalDate; distanceM: number }[] = [];
      const hrMaxMeasurements: NonNullable<ProfileFacts['hrMaxMeasurements']> = [];
      const effortConfirmations: ProfileEffortConfirmation[] = [];
      for (const row of runRows) {
        const date = LocalDateSchema.safeParse(row.date);
        if (!date.success) continue;
        if (
          row.source === 'garmin' &&
          date.data >= historyFrom &&
          row.distanceM > 0 &&
          Number.isFinite(row.distanceM)
        ) {
          historyRuns.push({ date: date.data, distanceM: row.distanceM });
        }
        const hr = ProfileHrMaxMeasurementSchema.safeParse({
          activityId: row.id,
          measuredOn: date.data,
          bpm: row.maxHr,
          rpe: row.rpe ?? undefined,
        });
        if (hr.success) hrMaxMeasurements.push(hr.data);
        if (row.confirmation !== null) {
          const confirmation = parseJson(ProfileEffortConfirmationSchema, row.confirmation);
          if (confirmation.ok && confirmation.value.activityId === row.id)
            effortConfirmations.push(confirmation.value);
        }
      }
      const { restingHr, sleep, nightHrv } = ProfileFactsSchema.shape;
      const resting = healthRows
        .map(({ measuredOn, restingHr: bpm }) => restingHr.safeParse({ measuredOn, bpm }))
        .find((result) => result.success);
      const lastSleep = healthRows
        .map(({ measuredOn, durationS, score }) =>
          sleep.safeParse({ measuredOn, durationS, score }),
        )
        .find((result) => result.success);
      const hrvNights = healthRows.filter(({ hrvMs }) => hrvMs !== null && hrvMs > 0);
      const hrv = nightHrv.safeParse({
        measuredOn: hrvNights[0]?.measuredOn,
        nights: hrvNights.length,
      });
      return {
        items: itemRows && parseItems(itemRows),
        sourceRevision: revisionRows?.[0]?.revision,
        syncedAt: syncRows[0]?.syncedAt,
        historyRuns,
        hrMaxMeasurements,
        effortConfirmations,
        restingHr: resting?.data,
        sleep: lastSleep?.data,
        nightHrv: hrv.success ? hrv.data : undefined,
      };
    },
  };
}
