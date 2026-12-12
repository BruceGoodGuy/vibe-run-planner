import {
  err,
  ok,
  WorkoutComparisonCandidateSchema,
  type LocalDate,
  type WorkoutComparisonCandidate,
  type WorkoutComparisonWrite,
} from '@run-planner/contracts';
import { and, desc, eq, exists, inArray, ne, notExists, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/sqlite-core';
import type { Db } from '../client';
import { activities, plans, workouts } from '../schema';

const planRevision = sql<string>`case when json_valid(${plans.validation})
  then json_extract(${plans.validation}, '$.revision') end`;
const workoutToken = sql<string>`json_array(${workouts.id}, ${workouts.planId}, ${planRevision},
  ${plans.engineVersion}, ${workouts.localDate}, ${workouts.type}, ${workouts.title},
  ${workouts.plannedDurationS}, ${workouts.structure}, ${workouts.trace}, ${workouts.criteria})`;
const ownedJoin = and(eq(workouts.planId, plans.id), eq(workouts.userId, plans.userId));
const other = alias(activities, 'claiming_activity');

function activatedBefore(userId: string, startAt: string) {
  return and(
    eq(plans.userId, userId),
    inArray(plans.status, ['active', 'archived']),
    sql`julianday(${plans.activatedAt}) < julianday(${startAt})`,
  );
}

function planAt(db: Db, userId: string, startAt: string) {
  return db
    .select({ id: plans.id })
    .from(plans)
    .where(activatedBefore(userId, startAt))
    .orderBy(desc(sql`julianday(${plans.activatedAt})`), desc(plans.createdAt), desc(plans.id))
    .limit(1);
}

function claimed(
  db: Db,
  userId: string,
  activityId: string,
  workoutId: string | typeof workouts.id,
) {
  return db
    .select({ id: other.id })
    .from(other)
    .where(
      and(
        eq(other.userId, userId),
        eq(other.matchedWorkoutId, workoutId),
        ne(other.id, activityId),
      ),
    );
}

export function workoutComparisonGuard(
  db: Db,
  userId: string,
  activityId: string,
  write: WorkoutComparisonWrite,
) {
  const { expected, matchedWorkoutId, token } = write;
  const freshClaim = matchedWorkoutId !== null && expected.matchedWorkoutId !== matchedWorkoutId;
  const candidate =
    token && matchedWorkoutId !== null
      ? db
          .select({ id: workouts.id })
          .from(workouts)
          .innerJoin(plans, ownedJoin)
          .where(
            and(
              activatedBefore(userId, expected.startAt),
              eq(workouts.id, matchedWorkoutId),
              sql`${workoutToken} = ${token}`,
              freshClaim
                ? and(
                    eq(workouts.localDate, expected.localDate),
                    eq(workouts.planId, planAt(db, userId, expected.startAt)),
                  )
                : undefined,
            ),
          )
      : undefined;
  return and(
    sql`${activities.matchedWorkoutId} is ${expected.matchedWorkoutId}`,
    eq(activities.localDate, expected.localDate),
    eq(activities.startAt, expected.startAt),
    candidate ? exists(candidate) : freshClaim ? sql`0` : undefined,
    freshClaim ? notExists(claimed(db, userId, activityId, matchedWorkoutId)) : undefined,
  );
}

export function userWorkoutComparisonRepo(db: Db, userId: string) {
  return {
    async candidates(activity: {
      id: string;
      localDate: LocalDate;
      startAt: string;
      matchedWorkoutId: string | null;
    }) {
      const { id, localDate, startAt, matchedWorkoutId } = activity;
      const rows = await db
        .select({
          id: workouts.id,
          planId: workouts.planId,
          planRevision,
          engineVersion: plans.engineVersion,
          localDate: workouts.localDate,
          type: workouts.type,
          title: workouts.title,
          durationS: workouts.plannedDurationS,
          segments: workouts.structure,
          criteria: workouts.criteria,
          trace: workouts.trace,
          token: workoutToken,
          claimed: exists(claimed(db, userId, id, workouts.id)).mapWith(Number),
        })
        .from(workouts)
        .innerJoin(plans, ownedJoin)
        .where(
          and(
            activatedBefore(userId, startAt),
            matchedWorkoutId !== null
              ? eq(workouts.id, matchedWorkoutId)
              : and(
                  eq(workouts.localDate, localDate),
                  eq(workouts.planId, planAt(db, userId, startAt)),
                ),
          ),
        );
      const out: WorkoutComparisonCandidate[] = [];
      for (const row of rows) {
        try {
          const parsed = WorkoutComparisonCandidateSchema.safeParse({
            ...row,
            segments: JSON.parse(row.segments) as unknown,
            trace: JSON.parse(row.trace) as unknown,
            criteria: row.criteria === null ? null : (JSON.parse(row.criteria) as unknown),
            claimed: row.claimed === 1,
          });
          if (!parsed.success) return err('corrupt_row' as const);
          out.push(parsed.data);
        } catch (error) {
          if (error instanceof SyntaxError) return err('corrupt_row' as const);
          throw error;
        }
      }
      return ok(out);
    },
  };
}
