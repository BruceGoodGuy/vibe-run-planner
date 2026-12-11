import { CrazyPlanSnapshotSchema } from '@run-planner/contracts';
import { MARATHON_M } from '@run-planner/domain';

/** Full còn sáu tuần, đủ mốc hợp lệ nhưng chưa có chạy dài 24 km trong bốn tuần. */
export const crazy42 = CrazyPlanSnapshotSchema.parse({
  today: '2026-12-14',
  race: { date: '2027-01-25', distanceM: MARATHON_M },
  benchmarkChoice: 'reuse',
  benchmark: {
    date: '2026-12-12',
    distanceM: 10000,
    timeS: 2700,
    rpe: 9,
    temperatureC: 25,
    elevationGainM: 20,
    gpsStable: true,
    sleepHoursNightBefore: 7,
    legGymWithin48h: false,
  },
  weeklyKm: Array<number>(12).fill(50),
  longestRunKm: 23,
  availability: [1, 3, 5, 6, 7].map((weekday) => ({
    weekday,
    maxMinutes: weekday === 7 ? 180 : 100,
  })),
  longRunWeekday: 7,
  legGymWeekdays: [2],
  upperGymWeekdays: [4],
  heartRate: { measuredHrMax: 188 },
  parQPositive: false,
});
