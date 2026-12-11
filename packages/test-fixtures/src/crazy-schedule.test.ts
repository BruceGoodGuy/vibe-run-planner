import type { CrazyPlanSnapshot } from '@run-planner/contracts';
import { generateCrazyPlan } from '@run-planner/domain';
import { describe, expect, it } from 'vitest';
import { crazy22, crazy22BeforeTest } from './profiles/crazy-22';

function generated(snapshot: CrazyPlanSnapshot) {
  const result = generateCrazyPlan(snapshot);
  if (!result.ok) throw new Error(JSON.stringify(result.error));
  return result.value;
}

describe('lịch Crazy mode', () => {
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
    const racePace = workouts.find(({ date }) => date === '2027-01-05');
    expect(racePace?.purpose).toBe('race_specific');
    expect(racePace?.segments.map(({ zone }) => zone)).toContain('HM');
    expect(
      workouts.some(
        ({ phase, segments }) => phase === 'taper' && segments.some(({ zone }) => zone === 'HM'),
      ),
    ).toBe(true);
  });
});
