import type { FitActivity, FitPosition, LocalDate, NewActivity } from '@run-planner/contracts';
import type { UserRepos } from '@run-planner/db';
import { addDays, buildRoute } from '@run-planner/domain';
import { createAnalysisService } from '../analysis';

/** Pace (s/km) và nhịp tim từng km của buổi Test 5K mẫu (màn MWorkout). */
const KM = [
  { paceS: 259, hr: 165, cadence: 176 },
  { paceS: 257, hr: 170, cadence: 177 },
  { paceS: 256, hr: 174, cadence: 178 },
  { paceS: 255, hr: 177, cadence: 179 },
  { paceS: 251, hr: 181, cadence: 180 },
];

function fitFor(startAt: string): FitActivity {
  const records: FitActivity['records'] = [];
  const laps: FitActivity['laps'] = [];
  let t = 0;
  KM.forEach(({ paceS, hr, cadence }, index) => {
    const lapStart = t;
    for (let s = 0; s < paceS; s += 2)
      records.push({
        t: lapStart + s,
        distanceM: index * 1000 + (s / paceS) * 1000,
        hr,
        cadenceSpm: cadence,
      });
    t += paceS;
    laps.push({
      startAt: new Date(Date.parse(startAt) + lapStart * 1000).toISOString(),
      timerS: paceS,
      elapsedS: paceS,
      distanceM: 1000,
      avgHr: hr,
      maxHr: hr + 2,
      avgCadenceSpm: cadence,
      intensity: 'active',
      wktStepIndex: null,
    });
  });
  records.push({ t, distanceM: 5000, hr: 183, cadenceSpm: 180 });
  return {
    session: {
      startAt,
      timerS: t,
      elapsedS: t,
      distanceM: 5000,
      avgHr: 173,
      maxHr: 183,
      avgCadenceSpm: 178,
    },
    laps,
    records,
    timerEvents: [{ t: 0, type: 'start' }],
  };
}

/** Vòng tròn 5 km quanh một điểm giả, mỗi 10 m một điểm, pace từng km theo `KM`. */
function loopPositions(): FitPosition[] {
  const radiusM = 5000 / (2 * Math.PI);
  return Array.from({ length: 501 }, (_, i) => {
    const angle = (i / 500) * 2 * Math.PI;
    const km = Math.min(4, Math.floor(i / 100));
    const before = KM.slice(0, km).reduce((sum, { paceS }) => sum + paceS, 0);
    return {
      t: before + ((KM[km]?.paceS ?? 0) * (i - km * 100)) / 100,
      distanceM: i * 10,
      lat: 21.05 + (radiusM * Math.sin(angle)) / 111_320,
      lon: 105.82 + (radiusM * (1 - Math.cos(angle))) / 103_900,
    };
  });
}

/** Buổi "Test 5K hết sức" đã phân tích, cho e2e màn Đánh giá (T24). Trả id buổi chạy. */
export async function seedTest5k(repo: UserRepos, today: LocalDate, now: string) {
  const date = addDays(today, -1);
  const startAt = `${date}T12:00:00.000Z`;
  const fit = fitFor(startAt);
  const activity: NewActivity = {
    source: 'garmin',
    sourceActivityId: 'e2e-test-5k',
    startAt,
    localDate: date,
    sport: 'running',
    name: 'Test 5K hết sức',
    durationS: fit.session.timerS,
    distanceM: 5000,
    elevationGainM: 8,
    avgHr: 173,
    maxHr: 183,
    fitObjectKey: null,
    shoeId: null,
    metrics: null,
    metricsVersion: null,
    laps: fit.laps.map((lap, lapIndex) => ({
      lapIndex,
      durationS: lap.timerS,
      distanceM: lap.distanceM,
      avgHr: lap.avgHr,
      maxHr: lap.maxHr,
      avgCadence: lap.avgCadenceSpm,
    })),
  };
  const saved = await repo.activities.upsert(activity);
  if (!saved.ok) throw new Error(saved.error);
  // T67: đường chạy giả là một vòng hồ 5 km, chỉ để e2e vẽ được hình.
  await repo.activities.importFromSync({
    source: 'garmin',
    sourceActivityId: activity.sourceActivityId,
    startAt,
    localDate: date,
    sport: activity.sport,
    name: activity.name,
    durationS: activity.durationS,
    distanceM: activity.distanceM,
    elevationGainM: activity.elevationGainM,
    avgHr: activity.avgHr,
    maxHr: activity.maxHr,
    fitObjectKey: null,
    route: buildRoute(loopPositions()),
  });
  await repo.healthDaily.upsert({
    localDate: date,
    restingHr: 48,
    hrvMs: 50,
    sleepDurationS: 6 * 3600 + 6 * 60,
    sleepScore: null,
    source: 'garmin',
  });
  const analyzed = await createAnalysisService(repo).refresh(saved.value.id, {
    asOf: now,
    fit,
    effort: { kind: 'test_or_race', measuredTimeS: fit.session.timerS },
    temperature: { celsius: 30, source: 'manual' },
    workoutType: { type: 'benchmark_test', source: 'manual', testDistanceM: 5000 },
  });
  if (!analyzed.ok) throw new Error(analyzed.error);
  return saved.value.id;
}
