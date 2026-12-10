import { describe, expect, it } from 'vitest';
import { generatePlan, preparePlan } from './service';

const fakeSource = {
  race: { distanceM: 10000, date: '2027-01-06', forecastTemperatureC: 28.5 },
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
    { weekday: 7, maxMinutes: 85 },
    { weekday: 3, maxMinutes: 30 },
  ],
  heartRate: { lthr: 170, measuredHrMax: 190 },
  longRunWeekday: 7,
  legGymWeekdays: [],
  upperGymWeekdays: [],
  parQPositive: false,
};

describe('use-case chuẩn bị plan', () => {
  const today = () => '2026-12-17';

  it('lấy ngày từ Clock và băm snapshot chuẩn hoá', async () => {
    const reverseKeys = (object: object) => Object.fromEntries(Object.entries(object).reverse());
    const first = await preparePlan({ loadInputs: () => Promise.resolve(fakeSource), today });
    const second = await preparePlan({
      loadInputs: () =>
        Promise.resolve({
          ...reverseKeys(fakeSource),
          benchmark: reverseKeys(fakeSource.benchmark),
          race: reverseKeys(fakeSource.race),
          heartRate: reverseKeys(fakeSource.heartRate),
          availability: [...fakeSource.availability].reverse(),
        }),
      today,
    });
    const next = await preparePlan({
      loadInputs: () => Promise.resolve(fakeSource),
      today: () => '2026-12-18',
    });

    if (!first.ok || !second.ok || !next.ok) throw new Error('Cần kết quả chuẩn bị plan');
    expect(first.value.snapshot.today).toBe('2026-12-17');
    const canonical =
      '{"availability":[{"maxMinutes":30,"weekday":3},{"maxMinutes":85,"weekday":7}],' +
      '"benchmark":{"date":"2026-12-12","distanceM":5000,"elevationGainM":10,"gpsStable":true,"rpe":9,"timeS":1265},' +
      '"heartRate":{"lthr":170,"measuredHrMax":190},"legGymWeekdays":[],"longRunWeekday":7,' +
      '"longestRunKm":12,"parQPositive":false,' +
      '"race":{"date":"2027-01-06","distanceM":10000,"forecastTemperatureC":28.5},' +
      '"today":"2026-12-17","upperGymWeekdays":[],"weeklyKm":[20,20,20,20,20,20,20,20,20,20,20,20]}';
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonical));
    expect(first.value.inputsHash).toBe(
      Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join(''),
    );
    expect(JSON.stringify(first)).toBe(JSON.stringify(second));
    expect(first.value.inputsHash).not.toBe(next.value.inputsHash);
  });

  it('chấp nhận snapshot chưa có dự báo nhiệt ngày đua', async () => {
    const race = { distanceM: fakeSource.race.distanceM, date: fakeSource.race.date };
    const result = await preparePlan({
      loadInputs: () => Promise.resolve({ ...fakeSource, race }),
      today,
    });

    if (!result.ok || result.value.preparation.intensity !== 'standard') {
      throw new Error('Cần dữ liệu plan thường');
    }
    expect(result.value.snapshot.race).toEqual(race);
    expect(result.value.preparation.goal.notes).toContain('RACE_FORECAST_UNKNOWN');
  });

  it.each([
    { ...fakeSource, parQPositive: 'no' },
    { ...fakeSource, heartRate: { lthr: 0 } },
    { ...fakeSource, longRunWeekday: 8 },
    { ...fakeSource, legGymWeekdays: [1, 1] },
    { ...fakeSource, weeklyKm: [20] },
    { ...fakeSource, availability: [fakeSource.availability[0], fakeSource.availability[0]] },
    { ...fakeSource, race: { ...fakeSource.race, extra: true } },
  ])('trả mã chung cho snapshot sai, không kèm dữ liệu đầu vào', async (inputs) => {
    expect(await preparePlan({ loadInputs: () => Promise.resolve(inputs), today })).toEqual({
      ok: false,
      error: { code: 'INVALID_PLAN_INPUT' },
    });
  });
});

it('sinh bản nháp từ snapshot đã kiểm và giữ nguyên hash lẫn byte plan', async () => {
  const inputs = {
    ...fakeSource,
    availability: [
      { weekday: 2, maxMinutes: 75 },
      { weekday: 4, maxMinutes: 75 },
      { weekday: 6, maxMinutes: 75 },
      { weekday: 7, maxMinutes: 100 },
    ],
    race: { distanceM: 10000, date: '2027-02-21' },
  };
  const today = () => '2026-12-17';
  const result = await generatePlan({ loadInputs: () => Promise.resolve(inputs), today });
  expect(result).toMatchObject({
    ok: true,
    value: { plan: { status: 'standard', race: inputs.race } },
  });
  const reordered = { ...inputs, availability: [...inputs.availability].reverse() };
  expect(JSON.stringify(result)).toBe(
    JSON.stringify(await generatePlan({ loadInputs: () => Promise.resolve(reordered), today })),
  );
});
