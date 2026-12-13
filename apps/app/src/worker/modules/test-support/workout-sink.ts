import { ok } from '@run-planner/contracts';
import type { WorkoutSink } from '../sync';

/** intervals.icu giả cho e2e (`ENV=test`): nhận mọi bài, không gọi mạng. */
export const testWorkoutSink: WorkoutSink = {
  upsert: (workouts) => Promise.resolve(ok(new Map(workouts.map(({ uid }) => [uid, uid])))),
  remove: () => Promise.resolve(ok(undefined)),
};
