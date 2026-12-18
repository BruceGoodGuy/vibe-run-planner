import { ActivityRouteSchema, type FitPosition } from '@run-planner/contracts';
import { describe, expect, it } from 'vitest';
import { buildRoute, ROUTE_TRIM_M, thinRoute } from './route';

/** Một độ vĩ khoảng 111,32 km. */
const LAT_PER_M = 1 / 111_320;

/** Chạy thẳng về phía bắc, 1 điểm mỗi 10 m, 3 m/s. `offsetM`: quãng đường đã có từ chặng trước. */
function line(totalM: number, offsetM = 0): FitPosition[] {
  return Array.from({ length: totalM / 10 + 1 }, (_, i) => ({
    t: 600 + (i * 10) / 3,
    distanceM: offsetM + i * 10,
    lat: 10 + i * 10 * LAT_PER_M,
    lon: 106.123456789,
  }));
}

/** Vòng tròn quay lại điểm xuất phát (chạy quanh khu nhà). */
function loop(totalM: number): FitPosition[] {
  const radiusM = totalM / (2 * Math.PI);
  const n = totalM / 10;
  return Array.from({ length: n + 1 }, (_, i) => {
    const angle = (i / n) * 2 * Math.PI;
    return {
      t: i * 3,
      distanceM: i * 10,
      lat: 21 + radiusM * Math.sin(angle) * LAT_PER_M,
      lon: 105 + (radiusM * (1 - Math.cos(angle))) / 103_900,
    };
  });
}

/** Khoảng cách xấp xỉ (mét) giữa hai điểm gần nhau. */
function metres(a: readonly [number, number], b: readonly [number, number]) {
  const dy = (a[0] - b[0]) / LAT_PER_M;
  const dx = (a[1] - b[1]) * 103_900;
  return Math.hypot(dx, dy);
}

describe('buildRoute (T67)', () => {
  it('bỏ 200 m đầu và cuối, đổi quãng đường và giờ về tính từ điểm đầu, làm tròn 4 chữ số', () => {
    const route = buildRoute(line(1000));
    const points = route?.points ?? [];
    expect(points[0]?.[2]).toBeGreaterThanOrEqual(ROUTE_TRIM_M);
    expect(points.at(-1)?.[2]).toBeLessThanOrEqual(1000 - ROUTE_TRIM_M);
    expect(points[0]?.[1]).toBe(106.1235);
    expect(points[0]?.[3]).toBe(Math.round((points[0]?.[2] ?? 0) / 3));
    expect(ActivityRouteSchema.safeParse(route).success).toBe(true);
  });

  it('quãng đường không bắt đầu từ 0 (file nhiều môn) vẫn cắt đủ 200 m đầu', () => {
    const route = buildRoute(line(1000, 25_000));
    const first = route?.points[0];
    expect(first?.[2]).toBeGreaterThanOrEqual(ROUTE_TRIM_M);
    expect(metres([first?.[0] ?? 0, first?.[1] ?? 0], [10, 106.123456789])).toBeGreaterThanOrEqual(
      ROUTE_TRIM_M - 10,
    );
  });

  it('đường chạy vòng: không còn điểm nào trong bán kính 200 m quanh nơi xuất phát', () => {
    const route = buildRoute(loop(3000));
    const points = route?.points ?? [];
    expect(points.length).toBeGreaterThan(2);
    for (const [lat, lon] of points) {
      expect(metres([lat, lon], [21, 105])).toBeGreaterThanOrEqual(ROUTE_TRIM_M - 10);
    }
  });

  it('rút còn tối đa số điểm cho phép, quãng đường tăng dần', () => {
    const points = buildRoute(line(21_000), 300)?.points ?? [];
    expect(points.length).toBeLessThanOrEqual(300);
    expect(points.length).toBeGreaterThan(290);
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

describe('thinRoute (T67)', () => {
  it('rút còn tối đa 30 điểm, giữ điểm đầu và cuối', () => {
    const route = buildRoute(line(21_000));
    if (!route) throw new Error('thiếu đường chạy');
    const thin = thinRoute(route);
    expect(thin.points.length).toBeLessThanOrEqual(30);
    expect(thin.points[0]).toEqual(route.points[0]);
    expect(thin.points.at(-1)).toEqual(route.points.at(-1));
  });
});
