import type { LocalDate, NewActivity } from '@run-planner/contracts';
import { addDays } from '@run-planner/domain';
import type { UserRepos } from '@run-planner/db';

export async function seedPlanTraining(repo: UserRepos, today: LocalDate, now: string) {
  const recent = addDays(today, -2);
  const mondayOffset = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7;
  const monday = addDays(today, -mondayOffset);
  function run(date: LocalDate, distanceM: number, sourceActivityId: string): NewActivity {
    return {
      source: 'garmin',
      sourceActivityId,
      startAt: `${date}T01:00:00.000Z`,
      localDate: date,
      sport: 'running',
      name: null,
      durationS: 1265,
      distanceM,
      elevationGainM: 10,
      avgHr: null,
      maxHr: null,
      fitObjectKey: null,
      shoeId: null,
      metrics: null,
      metricsVersion: null,
      laps: [],
    };
  }
  const benchmark = await repo.activities.upsert(run(recent, 5000, 'e2e-benchmark'));
  if (!benchmark.ok) throw new Error(benchmark.error);
  for (let week = 1; week <= 12; week++) {
    const result = await repo.activities.upsert(
      run(addDays(monday, -7 * week), 20000, `e2e-history-${week}`),
    );
    if (!result.ok) throw new Error(result.error);
  }
  await repo.healthDaily.upsert({
    localDate: recent,
    restingHr: 49,
    hrvMs: null,
    sleepDurationS: null,
    sleepScore: null,
    source: 'garmin',
  });
  await repo.syncState.advance('garmin', now);
  await repo.planProfile.saveItems(
    {
      lthr: { measuredOn: recent, bpm: 172 },
      benchmark: {
        activityId: benchmark.value.id,
        candidate: {
          date: recent,
          distanceM: 5000,
          timeS: 1265,
          elevationGainM: 10,
          gpsStable: true,
          rpe: 9,
        },
      },
    },
    'garmin',
  );
}
