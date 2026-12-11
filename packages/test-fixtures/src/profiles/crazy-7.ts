import { CrazyPlanSnapshotSchema } from '@run-planner/contracts';

/** 10K còn đúng bảy ngày. Cả cửa sổ dành cho taper, mốc cũ đã quá hạn. */
export const crazy7 = CrazyPlanSnapshotSchema.parse({
  today: '2026-12-14',
  race: { date: '2026-12-21', distanceM: 10000 },
  benchmarkChoice: 'retest',
  benchmark: {
    date: '2026-11-01',
    distanceM: 5000,
    timeS: 1560,
    rpe: 9,
    temperatureC: 24,
    elevationGainM: 8,
    gpsStable: true,
    sleepHoursNightBefore: 7,
    legGymWithin48h: false,
  },
  weeklyKm: Array<number>(12).fill(19),
  longestRunKm: 9,
  availability: [2, 4, 7].map((weekday) => ({ weekday, maxMinutes: 70 })),
  longRunWeekday: 7,
  legGymWeekdays: [1],
  upperGymWeekdays: [3],
  heartRate: { lthr: 168 },
  parQPositive: false,
});
