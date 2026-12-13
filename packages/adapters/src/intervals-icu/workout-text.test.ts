import type { WorkoutSegment } from '@run-planner/contracts';
import { describe, expect, it } from 'vitest';
import { workoutText } from './workout-text';

const run = (
  zone: WorkoutSegment['zone'],
  distanceM: number | null,
  durationS: number,
  target: WorkoutSegment['target'],
): WorkoutSegment => ({ zone, distanceM, durationS, target });
const pace = (fastS: number, slowS: number) => ({
  method: 'pace' as const,
  pace: { fastS, slowS },
});
const hr = (minBpm: number | null, maxBpm: number | null) => ({
  method: 'heart_rate' as const,
  zone: { name: 'E', pctMin: null, pctMax: null, minBpm, maxBpm, condition: null },
});

describe('workoutText', () => {
  it('pace theo cự ly: mét là mtr, dải chậm tới nhanh, kèm đơn vị /km', () => {
    expect(workoutText([run('E', 7315, 2605, pace(324, 356))])).toBe(
      '- Vùng E 7315mtr 5:56-5:24/km Pace',
    );
  });

  it('khối lặp có dòng trống trước và sau', () => {
    expect(
      workoutText([
        run('E', 1468, 523, pace(324, 356)),
        {
          repeat: 3,
          steps: [run('I', 684, 174, pace(249, 253)), run('E', 734, 262, pace(324, 356))],
        },
        run('E', 1472, 525, pace(324, 356)),
      ]),
    ).toBe(
      [
        '- Vùng E 1468mtr 5:56-5:24/km Pace',
        '',
        '3x',
        '- Vùng I 684mtr 4:13-4:09/km Pace',
        '- Vùng E 734mtr 5:56-5:24/km Pace',
        '',
        '- Vùng E 1472mtr 5:56-5:24/km Pace',
      ].join('\n'),
    );
  });

  it('nhịp tim: giữ đúng bpm của app trong ghi chú, không đổi sang %', () => {
    const text = workoutText([
      run('E', null, 1350, hr(124, 150)),
      run('E', 3325, 2100, hr(null, 151)),
      run('E', null, 20, hr(170, null)),
    ]);
    expect(text).toBe(
      [
        '- Vùng E nhịp tim 124-150 22m30s',
        '- Vùng E nhịp tim tối đa 151 3325mtr',
        '- Vùng E nhịp tim từ 170 20s',
      ].join('\n'),
    );
    expect(text).not.toMatch(/%|HR/);
  });

  it('RPE: chỉ gửi độ dài kèm ghi chú', () => {
    expect(workoutText([run('test', 5000, 2700, { method: 'rpe', min: 9, max: 10 })])).toBe(
      '- Test RPE 9-10 5000mtr',
    );
    expect(workoutText([run('E', null, 3600, { method: 'rpe', min: 2, max: 3 })])).toBe(
      '- Vùng E RPE 2-3 60m',
    );
  });
});
