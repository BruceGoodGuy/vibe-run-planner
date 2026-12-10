import { describe, expect, it } from 'vitest';
import { formatCrazyDuration, segmentTarget } from './crazy-format';

describe('segmentTarget', () => {
  it('hiện pace đều hoặc dải pace với một đơn vị', () => {
    expect(segmentTarget({ target: { method: 'pace', pace: { fastS: 283, slowS: 283 } } })).toBe(
      '4:43/km',
    );
    expect(segmentTarget({ target: { method: 'pace', pace: { fastS: 283, slowS: 294 } } })).toBe(
      '4:43–4:54/km',
    );
  });

  it('hiện vùng RPE', () => {
    expect(segmentTarget({ target: { method: 'rpe', min: 2, max: 3 } })).toBe('RPE 2–3');
  });

  it.each([
    [120, 150, 65, 79, '120–150 bpm'],
    [null, 150, 65, 79, '≤ 150 bpm'],
    [120, null, 65, 79, '≥ 120 bpm'],
    [null, null, 65, 79, '65–79% nhịp tim tham chiếu'],
    [null, null, null, 79, '≤ 79% nhịp tim tham chiếu'],
    [null, null, 65, null, '≥ 65% nhịp tim tham chiếu'],
    [null, null, null, null, 'Vùng nhịp tim E'],
  ])('định dạng vùng nhịp tim (%s, %s, %s, %s)', (minBpm, maxBpm, pctMin, pctMax, label) => {
    expect(
      segmentTarget({
        target: {
          method: 'heart_rate',
          zone: { name: 'E', condition: null, minBpm, maxBpm, pctMin, pctMax },
        },
      }),
    ).toBe(label);
  });
});

it('phân biệt giới hạn dừng với thời lượng dự kiến', () => {
  expect(formatCrazyDuration(5400, false)).toBe('tối đa 90 phút');
  expect(formatCrazyDuration(5400, true)).toBe('90 phút');
});
