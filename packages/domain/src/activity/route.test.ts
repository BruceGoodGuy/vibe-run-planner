import { ActivityRouteSchema, type FitPosition } from '@run-planner/contracts';
import { describe, expect, it } from 'vitest';
import { buildRoute, ROUTE_TRIM_M } from './route';

/** Chạy thẳng về phía bắc, 1 điểm mỗi 10 m, 3 m/s. */
function line(totalM: number): FitPosition[] {
  return Array.from({ length: totalM / 10 + 1 }, (_, i) => ({
    t: (i * 10) / 3,
    distanceM: i * 10,
    lat: 10 + i * 0.0000899,
    lon: 106.123456789,
  }));
}

describe('buildRoute (T67)', () => {
  it('cắt 200 m đầu và cuối, làm tròn toạ độ 5 chữ số', () => {
    const route = buildRoute(line(1000));
    expect(route).not.toBeNull();
    const points = route?.points ?? [];
    expect(points[0]?.[2]).toBe(ROUTE_TRIM_M);
    expect(points.at(-1)?.[2]).toBe(1000 - ROUTE_TRIM_M);
    expect(points[0]?.[1]).toBe(106.12346);
    expect(points).toHaveLength(61);
    expect(ActivityRouteSchema.safeParse(route).success).toBe(true);
  });

  it('rút còn tối đa số điểm cho phép, giữ điểm đầu và cuối sau khi cắt', () => {
    const route = buildRoute(line(21_000), 300);
    const points = route?.points ?? [];
    expect(points.length).toBeLessThanOrEqual(300);
    expect(points.length).toBeGreaterThan(290);
    expect(points[0]?.[2]).toBe(200);
    expect(points.at(-1)?.[2]).toBe(20_800);
    for (let i = 1; i < points.length; i += 1) {
      expect(points[i]?.[2]).toBeGreaterThan(points[i - 1]?.[2] ?? Infinity);
    }
  });

  it('buổi quá ngắn hoặc không có GPS thì không có đường chạy', () => {
    expect(buildRoute([])).toBeNull();
    expect(buildRoute(line(400))).toBeNull();
  });

  it('không đổi mảng đầu vào', () => {
    const input = line(600).reverse();
    const copy = input.map((p) => ({ ...p }));
    buildRoute(input);
    expect(input).toEqual(copy);
  });
});
