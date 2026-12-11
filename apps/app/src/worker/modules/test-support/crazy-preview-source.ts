import {
  LocalDateSchema,
  RequiredDataCodeSchema,
  type PlanPreparationInput,
} from '@run-planner/contracts';
import type { PlanCheckSources, PlanReadinessSource } from '../engine';

// Hồ sơ tổng hợp cho race HM trên canvas. Kết quả của buổi test tương lai chưa tồn tại.
const inputs = {
  race: { date: '2027-01-10', distanceM: 21097.5, forecastTemperatureC: 24 },
  benchmark: {
    date: '2026-12-15',
    distanceM: 5000,
    timeS: 1278,
    rpe: 9,
    temperatureC: 30,
    elevationGainM: 10,
    gpsStable: true,
    sleepHoursNightBefore: 7,
    legGymWithin48h: false,
  },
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
} satisfies PlanPreparationInput;

const today = LocalDateSchema.parse('2026-12-17');
export const testCrazyPreviewSources: Extract<PlanCheckSources, PlanReadinessSource> = {
  today: () => today,
  loadInputs: () => Promise.resolve(inputs),
  loadReadiness: () =>
    Promise.resolve(
      RequiredDataCodeSchema.options.map((code) => ({
        code,
        status: 'ok',
      })),
    ),
};
