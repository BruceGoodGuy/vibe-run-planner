import { ROUTE_MAX_POINTS, type ActivityRoute, type FitPosition } from '@run-planner/contracts';

/** Vùng riêng tư quanh điểm xuất phát và về đích (T67): bỏ 200 m đầu và 200 m cuối. */
export const ROUTE_TRIM_M = 200;

/** Số điểm của hình thu nhỏ trong Lịch sử chạy (T67): đủ vẽ 80×56, không trả thừa toạ độ. */
export const ROUTE_THUMBNAIL_POINTS = 30;

/** Làm tròn 4 chữ số thập phân, khoảng 11 m: đủ để vẽ, không lưu chính xác hơn mức cần. */
const round4 = (value: number) => Math.round(value * 1e4) / 1e4;

const EARTH_RADIUS_M = 6_371_000;

/** Khoảng cách theo mặt cầu (haversine), mét. */
function distanceBetween(a: FitPosition, b: FitPosition): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Lấy tối đa `limit` điểm cách đều theo quãng đường, giữ điểm đầu và cuối. */
function sample<T>(items: readonly T[], limit: number, distanceOf: (item: T) => number): T[] {
  if (items.length <= limit) return [...items];
  const first = items[0] as T;
  const last = items.at(-1) as T;
  const step = (distanceOf(last) - distanceOf(first)) / (limit - 1);
  const picked: T[] = [];
  let index = 0;
  for (let i = 0; i < limit; i += 1) {
    const target = distanceOf(first) + step * i;
    while (index < items.length - 1 && distanceOf(items[index] as T) < target) index += 1;
    const item = items[index] as T;
    if (picked.at(-1) !== item) picked.push(item);
  }
  return picked;
}

/**
 * Dựng đường chạy để lưu từ toạ độ của file FIT (T67). Hàm thuần.
 * Bỏ mọi điểm trong 200 m đầu và cuối theo quãng đường của chính buổi chạy (tính từ điểm đầu tiên,
 * không giả định quãng đường bắt đầu từ 0), và mọi điểm cách điểm xuất phát hoặc về đích dưới
 * 200 m theo đường chim bay (đường vòng quanh nhà, GPS trôi lúc bắt sóng). Rồi lấy tối đa
 * `ROUTE_MAX_POINTS` điểm cách đều. Còn dưới 2 điểm thì trả `null`.
 */
export function buildRoute(
  positions: readonly FitPosition[],
  maxPoints: number = ROUTE_MAX_POINTS,
): ActivityRoute | null {
  const sorted = [...positions].sort((a, b) => a.t - b.t);
  const start = sorted[0];
  const end = sorted.at(-1);
  if (!start || !end) return null;
  const kept = sorted.filter(
    (p) =>
      p.distanceM - start.distanceM >= ROUTE_TRIM_M &&
      end.distanceM - p.distanceM >= ROUTE_TRIM_M &&
      distanceBetween(p, start) >= ROUTE_TRIM_M &&
      distanceBetween(p, end) >= ROUTE_TRIM_M,
  );
  const limit = Math.max(2, Math.min(maxPoints, ROUTE_MAX_POINTS));
  const picked = sample(kept, limit, (p) => p.distanceM);
  if (picked.length < 2) return null;
  return {
    points: picked.map(({ lat, lon, distanceM, t }) => [
      round4(lat),
      round4(lon),
      Math.round(distanceM - start.distanceM),
      Math.round(t - start.t),
    ]),
  };
}

/** Rút một đường chạy đã lưu còn tối đa `limit` điểm, cho hình thu nhỏ (T67). */
export function thinRoute(
  route: ActivityRoute,
  limit: number = ROUTE_THUMBNAIL_POINTS,
): ActivityRoute {
  return { points: sample(route.points, Math.max(2, limit), (p) => p[2]) };
}
