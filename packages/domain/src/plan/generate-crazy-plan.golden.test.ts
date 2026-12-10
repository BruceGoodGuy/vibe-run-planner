import {
  CrazyPlanPreviewSchema,
  RequiredDataCodeSchema,
  type CrazyPlanSnapshot,
} from '@run-planner/contracts';
import { describe, expect, it } from 'vitest';
import { validatePlan } from '../validate/validate-plan';
import { crazy7 } from './fixtures/crazy-7';
import { crazy22, crazy22BeforeTest } from './fixtures/crazy-22';
import { crazy42 } from './fixtures/crazy-42';
import { generateCrazyPlan } from './generate-crazy-plan';

const ready = {
  requiredData: RequiredDataCodeSchema.options.map((code) => ({ code, status: 'ok' as const })),
};

function generated(snapshot: CrazyPlanSnapshot) {
  const result = generateCrazyPlan(snapshot);
  if (!result.ok) throw new Error(JSON.stringify(result.error));
  return result.value;
}

describe('golden Crazy mode', () => {
  it.each([
    ['7 ngày · 10K chỉ taper E', crazy7, 7],
    ['22 ngày · HM sau test', crazy22, 22],
    ['42 ngày · Full về đích', crazy42, 42],
  ] as const)('%s', (_label, snapshot, days) => {
    const first = generated(snapshot);
    const second = generated(snapshot);
    expect(first.daysToRace).toBe(days);
    expect(CrazyPlanPreviewSchema.parse(first)).toEqual(first);
    expect(
      validatePlan(first, snapshot, ready).results.filter(({ status }) => status === 'fail'),
    ).toEqual([]);
    expect(JSON.stringify(second)).toBe(JSON.stringify(first));
    expect(JSON.stringify(first, null, 2)).toMatchSnapshot();
  });

  it('HM 10/01/2027 giữ khối test, hồi phục, tăng tải, taper và bài chính theo §4.1', () => {
    const before = generated(crazy22BeforeTest);
    const after = generated(crazy22);
    expect(before.benchmark).toMatchObject({
      status: 'test_scheduled',
      test: { date: '2026-12-19', distanceM: 5000 },
    });
    expect(before.goal).toBeNull();
    expect(after.goal?.daysToRace).toBe(22);
    expect(after.blocks).toEqual([
      { kind: 'test_recovery', startDate: '2026-12-19', endDate: '2026-12-20' },
      { kind: 'build', startDate: '2026-12-21', endDate: '2026-12-30' },
      { kind: 'taper', startDate: '2026-12-31', endDate: '2027-01-09' },
      { kind: 'race', startDate: '2027-01-10', endDate: '2027-01-10' },
    ]);
    const workouts = after.weeks.flatMap(({ workouts }) => workouts);
    expect(workouts.some(({ date }) => date === '2026-12-19')).toBe(false);
    expect(workouts.find(({ date }) => date === '2026-12-20')?.purpose).toBe('recovery');
    expect(workouts.find(({ date }) => date === '2026-12-22')?.purpose).toBe('lactate_threshold');
    expect(workouts.find(({ date }) => date === '2026-12-27')).toMatchObject({
      purpose: 'long_endurance',
      trace: { secondary_purpose: 'race_specific' },
    });
    const interval = workouts.find(({ date }) => date === '2026-12-29');
    expect(interval?.segments.filter(({ zone }) => zone === 'I')).toHaveLength(3);
    expect(workouts.find(({ date }) => date === '2027-01-05')).toMatchObject({
      purpose: 'race_specific',
      segments: expect.arrayContaining([expect.objectContaining({ zone: 'HM' })]),
    });
    expect(
      workouts.some(
        ({ phase, segments }) => phase === 'taper' && segments.some(({ zone }) => zone === 'HM'),
      ),
    ).toBe(true);
  });
});
