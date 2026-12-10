import {
  PlanPreparationSnapshotSchema,
  LocalDateSchema,
  type PlanPreparationSnapshot,
} from '@run-planner/contracts';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { addDays } from '../local-date';
import { prepareStandardPlan, trainingWeek } from './standard-plan';

const date = (value: string) => LocalDateSchema.parse(value);
const snapshot = (overrides: Partial<PlanPreparationSnapshot> = {}) =>
  PlanPreparationSnapshotSchema.parse({
    today: '2026-12-17',
    race: { distanceM: 10000, date: '2027-01-06', forecastTemperatureC: 28.5 },
    benchmark: {
      date: '2026-12-12',
      distanceM: 5000,
      timeS: 1265,
      rpe: 9,
      elevationGainM: 10,
      gpsStable: true,
      temperatureC: 24,
      sleepHoursNightBefore: 7,
      legGymWithin48h: false,
    },
    weeklyKm: [50, 50, 50, 50, 50, 50, 50, 50, 24, 12, 20, 20.5],
    longestRunKm: 12,
    availability: [
      { weekday: 7, maxMinutes: 85 },
      { weekday: 3, maxMinutes: 30 },
      { weekday: 5, maxMinutes: 45 },
    ],
    heartRate: { measuredHrMax: 190 },
    longRunWeekday: 7,
    legGymWeekdays: [],
    upperGymWeekdays: [],
    parQPositive: false,
    ...overrides,
  });

describe('chuẩn bị plan thường', () => {
  it('tính trung bình 4 tuần, lấy mốc/VDOT/vùng tập và giữ tiến bộ 0 giây', () => {
    const result = prepareStandardPlan(snapshot());
    if (!result.ok || result.value.intensity !== 'standard')
      throw new Error('Cần dữ liệu plan thường');

    expect(result.value.avgWeeklyKm).toBe(19.125);
    expect(result.value.benchmark.vdot).toBeGreaterThan(30);
    expect(result.value.trainingPaces.easy.fastS).toBeLessThan(
      result.value.trainingPaces.easy.slowS,
    );
    expect(result.value.hrZones.basis).toBe('hrmax');
    expect(result.value.goal.notes).toContain('PROGRESS_RULE_PENDING');
    expect(result.value.goal.steps.at(-1)).toMatchObject({ code: 'PROGRESS', deltaS: 0 });
  });

  it('tuần bắt đầu thứ Hai, cắt theo ngày bắt đầu/race và giữ lịch rảnh theo thứ tự', () => {
    const input = snapshot();
    expect(trainingWeek(input, 0)).toEqual({
      startDate: '2026-12-17',
      endDate: '2026-12-20',
      partial: true,
      slots: [
        { date: '2026-12-18', maxMinutes: 45 },
        { date: '2026-12-20', maxMinutes: 85 },
      ],
    });
    expect(trainingWeek(input, 1)).toMatchObject({
      startDate: '2026-12-21',
      endDate: '2026-12-27',
      partial: false,
    });
    expect(trainingWeek(input, 3)).toEqual({
      startDate: '2027-01-04',
      endDate: '2027-01-05',
      partial: true,
      slots: [],
    });
    expect(trainingWeek(input, 4)).toBeNull();
    expect(trainingWeek(input, -1)).toBeNull();
    expect(trainingWeek(input, 0.5)).toBeNull();
  });

  it('trả lý do nếu race đã tới hoặc lịch trước race không có ngày chạy được', () => {
    const input = snapshot();
    expect(prepareStandardPlan({ ...input, today: input.race.date })).toEqual({
      ok: false,
      error: { code: 'RACE_NOT_IN_FUTURE' },
    });
    expect(prepareStandardPlan({ ...input, today: date('2027-01-04') })).toEqual({
      ok: false,
      error: { code: 'NO_AVAILABLE_TRAINING_DAY' },
    });
  });

  it('cần test khi mốc hết hạn (V02) và chặn test hết sức khi PAR-Q+ dương', () => {
    const input = snapshot();
    if (!input.benchmark) throw new Error('Cần mốc mẫu');
    const stale = { ...input, benchmark: { ...input.benchmark, date: date('2026-10-01') } };
    const result = prepareStandardPlan(stale);
    if (
      result.ok ||
      result.error.code !== 'BENCHMARK_TEST_REQUIRED' ||
      !('flags' in result.error)
    ) {
      throw new Error('Cần yêu cầu test lại mốc');
    }
    expect(result.error.flags.map(({ code }) => code)).toContain('STALE');
    expect(prepareStandardPlan({ ...stale, parQPositive: true })).toMatchObject({
      ok: false,
      error: { code: 'BENCHMARK_TEST_BLOCKED_BY_PAR_Q' },
    });
  });

  it('chuẩn bị lịch cho ngày đầu của miền LocalDate', () => {
    const input = snapshot();
    if (!input.benchmark) throw new Error('Cần mốc mẫu');
    const today = date('0000-01-01');
    const early = {
      ...input,
      today,
      benchmark: { ...input.benchmark, date: today },
      race: { ...input.race, date: date('0000-01-10') },
    };
    expect(trainingWeek(early, 0)).toMatchObject({ startDate: today, partial: true });
    expect(prepareStandardPlan(early).ok).toBe(true);
  });

  it('PAR-Q+ dương chỉ chuẩn bị pace E và nhắc hỏi bác sĩ', () => {
    const result = prepareStandardPlan(snapshot({ parQPositive: true }));
    if (!result.ok || result.value.intensity !== 'easy_only') {
      throw new Error('Cần dữ liệu tập nhẹ');
    }
    expect(result.value.advisory).toBe('CONSULT_DOCTOR');
    expect(result.value.easyPace.fastS).toBeLessThan(result.value.easyPace.slowS);
    expect(result.value).not.toHaveProperty('goal');
    expect(result.value).not.toHaveProperty('trainingPaces');
    expect(result.value).not.toHaveProperty('hrZones');
  });

  it('cùng snapshot ra cùng byte, các ngày rảnh nằm trong tuần trước race', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 7, max: 100 }),
        fc.integer({ min: 0, max: 6 }),
        fc.uniqueArray(
          fc.record({
            weekday: fc.integer({ min: 1, max: 7 }),
            maxMinutes: fc.integer({ min: 10, max: 120 }),
          }),
          { minLength: 1, maxLength: 7, selector: (slot) => slot.weekday },
        ),
        fc.array(fc.integer({ min: 0, max: 100 }), { minLength: 12, maxLength: 12 }),
        fc.boolean(),
        fc.boolean(),
        (days, offset, availability, weeklyKm, hasBenchmark, parQPositive) => {
          const input = snapshot();
          const today = addDays(input.today, offset);
          const raw = {
            ...input,
            today,
            race: { ...input.race, date: addDays(today, days) },
            availability,
            weeklyKm,
            benchmark: hasBenchmark ? input.benchmark : null,
            parQPositive,
          };
          const current = snapshot(raw);
          const reverse = PlanPreparationSnapshotSchema.parse(
            Object.fromEntries(
              Object.entries({ ...raw, availability: [...availability].reverse() }).reverse(),
            ),
          );
          expect(JSON.stringify(prepareStandardPlan(current))).toBe(
            JSON.stringify(prepareStandardPlan(reverse)),
          );
          let nextStart = today;
          for (let i = 0; ; i += 1) {
            const week = trainingWeek(current, i);
            if (!week) break;
            expect(week.startDate).toBe(nextStart);
            expect(week.endDate < current.race.date).toBe(true);
            nextStart = addDays(week.endDate, 1);
            for (const slot of week.slots) {
              expect(slot.date >= week.startDate && slot.date <= week.endDate).toBe(true);
              const weekday = new Date(`${slot.date}T00:00:00Z`).getUTCDay() || 7;
              expect(availability).toContainEqual({ weekday, maxMinutes: slot.maxMinutes });
            }
          }
          expect(nextStart).toBe(current.race.date);
        },
      ),
    );
  });
});
