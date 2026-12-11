import { PlanPreparationSnapshotSchema, type PlanPreparationInput } from '@run-planner/contracts';
import { HALF_MARATHON_M, MARATHON_M } from '@run-planner/domain';

const benchmark = {
  date: '2026-12-12',
  distanceM: 5000,
  timeS: 1265,
  rpe: 9,
  elevationGainM: 10,
  gpsStable: true,
  sleepHoursNightBefore: 7,
  legGymWithin48h: false,
};
const race10k = { date: '2027-02-22', distanceM: 10000 };

function standardProfile(avgWeeklyKm: number, inputs: Partial<PlanPreparationInput> = {}) {
  return PlanPreparationSnapshotSchema.parse({
    today: '2026-12-14',
    race: race10k,
    benchmark,
    weeklyKm: Array<number>(12).fill(avgWeeklyKm),
    longestRunKm: 12,
    availability: [1, 2, 3, 4, 5, 7].map((weekday) => ({ weekday, maxMinutes: 120 })),
    longRunWeekday: 7,
    legGymWeekdays: [],
    upperGymWeekdays: [],
    heartRate: { measuredHrMax: 190 },
    parQPositive: false,
    ...inputs,
  });
}

/** Mức nền dưới 20 km/tuần và chưa có mốc: xếp test 3K. */
export const novice = standardProfile(12, {
  benchmark: null,
  longestRunKm: 6,
  availability: [2, 4, 7].map((weekday) => ({ weekday, maxMinutes: 60 })),
});

export const tenK = standardProfile(30);

export const halfMarathon = standardProfile(60, {
  race: { date: '2027-03-08', distanceM: HALF_MARATHON_M },
  longestRunKm: 22,
  heartRate: { lthr: 172 },
  legGymWeekdays: [3],
});

/** PAR-Q+ dương: chỉ E, kể cả khi thiếu nhịp tim và mốc. */
export const injured = standardProfile(25, {
  benchmark: null,
  heartRate: {},
  parQPositive: true,
});

const raceMarathon = { date: '2027-04-05', distanceM: MARATHON_M };
export const marathon = standardProfile(55, { race: raceMarathon, longestRunKm: 24 });
export const marathonShortLongRun = standardProfile(55, {
  race: raceMarathon,
  longestRunKm: 23.9,
});

/** Mốc 43 ngày tuổi, quá hạn một ngày: xếp test 5K ở mức nền này. */
export const staleFiveK = standardProfile(30, {
  race: { date: '2027-02-08', distanceM: 5000 },
  benchmark: { ...benchmark, date: '2026-11-01' },
});
