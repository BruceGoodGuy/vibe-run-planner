import { describe, expect, it } from 'vitest';
import { preparePlan } from './service';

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
  heartRate: { lthr: 170 },
  parQPositive: false,
};

describe('use-case chuẩn bị plan', () => {
  const today = () => '2026-12-17';

  it('lấy ngày từ Clock và băm snapshot chuẩn hoá', async () => {
    const first = await preparePlan({ loadInputs: () => Promise.resolve(fakeSource), today });
    const second = await preparePlan({
      loadInputs: () =>
        Promise.resolve({
          ...Object.fromEntries(Object.entries(fakeSource).reverse()),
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
    expect(first.value.inputsHash).toMatch(/^[a-f0-9]{64}$/);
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
    { ...fakeSource, heartRate: {} },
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
