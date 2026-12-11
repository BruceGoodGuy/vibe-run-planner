import { CrazyPlanSnapshotSchema } from '@run-planner/contracts';
import { HALF_MARATHON_M } from '@run-planner/domain';

const benchmark = {
  date: '2026-12-19',
  distanceM: 5000,
  timeS: 1265,
  rpe: 9,
  temperatureC: 24,
  elevationGainM: 10,
  gpsStable: true,
  sleepHoursNightBefore: 7,
  legGymWithin48h: false,
};

/** Canvas HM 10/01/2027, ngay sau khi có mốc 5K 21:05 ngày 19/12. */
export const crazy22 = CrazyPlanSnapshotSchema.parse({
  today: '2026-12-19',
  race: { date: '2027-01-10', distanceM: HALF_MARATHON_M, forecastTemperatureC: 24 },
  benchmarkChoice: 'reuse',
  benchmark,
  weeklyKm: Array<number>(12).fill(38),
  longestRunKm: 16,
  availability: [2, 3, 4, 6, 7].map((weekday) => ({
    weekday,
    maxMinutes: weekday === 7 ? 150 : 90,
  })),
  longRunWeekday: 7,
  legGymWeekdays: [],
  upperGymWeekdays: [1],
  heartRate: { measuredHrMax: 190 },
  parQPositive: false,
});

/** Preview trước test của cùng race. Từ 17/12 còn 24 ngày, từ ngày test còn 22 ngày. */
export const crazy22BeforeTest = CrazyPlanSnapshotSchema.parse({
  ...crazy22,
  today: '2026-12-17',
  benchmark: { ...benchmark, date: '2026-12-15', temperatureC: 29 },
  benchmarkChoice: 'retest',
});
