/**
 * Công thức Daniels & Gilbert (1979), "Oxygen Power: Performance Tables for Distance Runners".
 *
 * CHỈ dùng cho `scripts/generate-vdot-table.mjs` (gốc repo) (sinh `vdot-table.ts`) và test soát chéo.
 * Code chạy thật tra bảng hằng số, vì ECMAScript chỉ định nghĩa `Math.exp` ở mức "xấp xỉ theo
 * cài đặt" nên tính lúc chạy có thể lệch giữa runtime. Luật dependency-cruiser
 * `vdot-formula-only-for-generator` chặn code khác import file này.
 *
 *   v   = tốc độ trung bình (m/phút), t = thời gian (phút)
 *   VO2 = −4,60 + 0,182258·v + 0,000104·v²
 *   %   = 0,8 + 0,1894393·e^(−0,012778·t) + 0,2989558·e^(−0,1932605·t)
 *   VDOT = VO2 / %
 */

/** Chi phí oxy (ml/kg/phút) khi chạy ở tốc độ `metersPerMinute`. */
export const oxygenCost = (metersPerMinute: number): number =>
  -4.6 + 0.182258 * metersPerMinute + 0.000104 * metersPerMinute ** 2;

/** Tỉ lệ VO2max giữ được trong `minutes` phút chạy hết sức. */
export const fractionOfMax = (minutes: number): number =>
  0.8 + 0.1894393 * Math.exp(-0.012778 * minutes) + 0.2989558 * Math.exp(-0.1932605 * minutes);

/** VDOT của một thành tích `meters` mét trong `seconds` giây. */
export const vdotFor = (meters: number, seconds: number): number => {
  const minutes = seconds / 60;
  return oxygenCost(meters / minutes) / fractionOfMax(minutes);
};

/** Thời gian (giây, chưa làm tròn) để đạt đúng `vdot` ở cự ly `meters`. Chia đôi; VDOT giảm khi t tăng. */
export function secondsFor(meters: number, vdot: number): number {
  let lo = 60; // 1 phút
  let hi = 60 * 600; // 10 giờ
  for (let i = 0; i < 200; i += 1) {
    const mid = (lo + hi) / 2;
    if (vdotFor(meters, mid) > vdot) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/**
 * % VO2max của pace tập khi VDOT ≥ 40, khớp từ 31 điểm VDOT O2 (2026-12-07), lệch ≤ 2 s/km.
 * Dùng chung cho script sinh bảng pace và test.
 */
export const TRAINING_FRACTIONS = {
  easySlow: 0.621,
  easyFast: 0.7015,
  threshold: 0.88,
  interval: 0.9725,
} as const;

/**
 * Pace (giây/km) chạy ở `fraction` × VDOT ml/kg/phút: nghiệm dương của phương trình chi phí oxy.
 * Dùng cho `scripts/generate-training-pace-table.mjs`.
 */
export function paceAtFraction(fraction: number, vdot: number): number {
  const a = 0.000104;
  const b = 0.182258;
  const c = -4.6 - fraction * vdot;
  const metersPerMinute = (-b + Math.sqrt(b * b - 4 * a * c)) / (2 * a);
  return 60000 / metersPerMinute;
}
