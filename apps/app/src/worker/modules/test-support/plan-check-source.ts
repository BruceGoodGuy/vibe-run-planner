import {
  LocalDateSchema,
  RequiredDataCodeSchema,
  type PlanPreparationInput,
  type RequiredDataItem,
} from '@run-planner/contracts';
import type { PlanCheckSources } from '../engine';

// Dữ liệu tổng hợp cho Worker ENV=test. Nằm cạnh các adapter test-support chạy trong e2e.
const inputs = {
  race: { date: '2027-02-21', distanceM: 10000 },
  benchmark: {
    date: '2026-12-12',
    distanceM: 5000,
    timeS: 1265,
    rpe: 9,
    elevationGainM: 10,
    gpsStable: true,
  },
  weeklyKm: Array.from({ length: 12 }, () => 20),
  longestRunKm: 12,
  availability: [
    { weekday: 2, maxMinutes: 75 },
    { weekday: 4, maxMinutes: 75 },
    { weekday: 6, maxMinutes: 75 },
    { weekday: 7, maxMinutes: 100 },
  ],
  heartRate: { measuredHrMax: 190 },
  longRunWeekday: 7,
  legGymWeekdays: [],
  upperGymWeekdays: [],
  parQPositive: false,
} satisfies PlanPreparationInput;

const requiredData: RequiredDataItem[] = RequiredDataCodeSchema.options.map((code) => ({
  code,
  status: code === 'race_forecast' ? 'missing' : 'ok',
}));
const today = LocalDateSchema.parse('2026-12-17');

export const testPlanCheckSources: PlanCheckSources = {
  today: () => today,
  loadInputs: () => Promise.resolve(inputs),
  loadReadiness: () => Promise.resolve(requiredData),
};
