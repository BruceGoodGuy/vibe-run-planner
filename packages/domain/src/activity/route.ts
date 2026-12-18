import { ROUTE_MAX_POINTS, type ActivityRoute, type FitPosition } from '@run-planner/contracts';

/** Vùng riêng tư quanh điểm xuất phát và về đích (T67): bỏ 200 m đầu và 200 m cuối. */
export const ROUTE_TRIM_M = 200;

/** Làm tròn 5 chữ số thập phân, khoảng 1 m: đủ để vẽ, không cần độ chính xác cao hơn. */
const round5 = (value: number) => Math.round(value * 1e5) / 1e5;

/**
 * Dựng đường chạy để lưu từ toạ độ của file FIT (T67). Hàm thuần.
 * Cắt `ROUTE_TRIM_M` đầu và cuối theo quãng đường cộng dồn, rồi lấy tối đa `ROUTE_MAX_POINTS` điểm
 * cách đều theo quãng đường. Còn dưới 2 điểm thì trả `null` (buổi quá ngắn hoặc không có GPS).
 */
export function buildRoute(
  positions: readonly FitPosition[],
  maxPoints: number = ROUTE_MAX_POINTS,
): ActivityRoute | null {
  const sorted = [...positions].sort((a, b) => a.t - b.t);
  const last = sorted.at(-1);
  if (!last) return null;
  const from = ROUTE_TRIM_M;
  const to = last.distanceM - ROUTE_TRIM_M;
  const kept = sorted.filter(({ distanceM }) => distanceM >= from && distanceM <= to);
  if (kept.length < 2) return null;

  const limit = Math.max(2, Math.min(maxPoints, ROUTE_MAX_POINTS));
  const picked: FitPosition[] = [];
  if (kept.length <= limit) {
    picked.push(...kept);
  } else {
    const first = kept[0] as FitPosition;
    const end = kept.at(-1) as FitPosition;
    const step = (end.distanceM - first.distanceM) / (limit - 1);
    let index = 0;
    for (let i = 0; i < limit; i += 1) {
      const target = first.distanceM + step * i;
      while (index < kept.length - 1 && (kept[index] as FitPosition).distanceM < target) index += 1;
      const point = kept[index] as FitPosition;
      if (picked.at(-1) !== point) picked.push(point);
    }
  }
  if (picked.length < 2) return null;
  return {
    points: picked.map(({ lat, lon, distanceM, t }) => [
      round5(lat),
      round5(lon),
      Math.round(distanceM),
      Math.round(t),
    ]),
  };
}
