import { err, ok, type Result } from '@run-planner/contracts';
import { timeAtVdot, vdotFromPerformance, type Performance, type VdotError } from '../vdot/vdot';
import {
  HEAT_MAX_TEMPERATURE_C,
  HEAT_MIN_DISTANCE_M,
  HEAT_OBSERVED_MAX_C,
  HEAT_REFERENCES,
  HEAT_STEPS_C,
  HEAT_TABLES,
  type HeatGroup,
  type HeatReference,
  type HeatTableSource,
} from './heat-adjustment';

/** Điều kiện lúc chạy mốc. Dạng object để thêm điều kiện khác (độ ẩm…) không phải đổi chữ ký. */
export interface HeatConditions {
  readonly temperatureC: number;
  /** Bộ số liệu tham chiếu người dùng chọn trong hồ sơ. Bắt buộc, không có mặc định. */
  readonly heatReference: HeatReference;
}

export interface HeatNormalization {
  /** Thời gian quy về nhiệt độ tối ưu (giây, làm tròn 0,1 s). Dùng để tra VDOT. */
  readonly timeS: number;
  readonly originalTimeS: number;
  readonly temperatureC: number;
  /** Tốc độ marathon tương đương (m/s) dùng để chọn nhóm trong bảng. */
  readonly marathonSpeedMps: number;
  /** % mất tốc độ do nóng (làm tròn 0,01). 0 nếu không nóng hơn tối ưu. */
  readonly speedLossPct: number;
  /** Hệ số của spec §11.2: thời gian chuẩn = thời gian ÷ (1 + hệ số). */
  readonly coefficient: number;
  /**
   * true khi ngoài dữ liệu đo: nóng hơn 25,2°C (mức cao nhất thực đo) hoặc hơn tối ưu quá 20°C
   * (ngoại suy bậc hai của app). Giao diện phải ghi là ngoại suy.
   */
  readonly extrapolated: boolean;
  /** true khi mốc là HM: dữ liệu bảng là marathon, áp cho HM là ngoại suy theo cự ly. */
  readonly distanceExtrapolated: boolean;
  /** false khi mốc ngắn hơn HM: không hiệu chỉnh, `timeS` = thời gian thật. */
  readonly applied: boolean;
  readonly heatReference: HeatReference;
  readonly source: HeatTableSource;
}

/** Trên `HEAT_MAX_TEMPERATURE_C`: không ngoại suy, mốc không dùng được. */
export type HeatError = VdotError | 'HEAT_BEYOND_DATA';

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/**
 * Hệ số `a` (điểm %/°C²) để ngoại suy bậc hai: độ dốc của L theo Δ² trên đoạn cuối của bảng
 * (15→20°C), a = (L₂₀ − L₁₅) / (20² − 15²). El Helou 2012 mô tả tốc độ theo nhiệt độ là hàm bậc
 * hai có đỉnh ở nhiệt độ tối ưu. Không khớp một parabol qua gốc cho cả bảng: số liệu tăng nhanh
 * hơn Δ² (Q1: 0,82 → 15,03 trong khi Δ² chỉ gấp 16), khớp toàn bảng sẽ đánh giá thấp phần nóng.
 */
export function quadraticCoefficient(group: HeatGroup): number {
  const n = HEAT_STEPS_C.length;
  const d1 = HEAT_STEPS_C[n - 2] ?? 0;
  const d2 = HEAT_STEPS_C[n - 1] ?? 0;
  const l1 = group.speedLossPct[n - 2] ?? 0;
  const l2 = group.speedLossPct[n - 1] ?? 0;
  return (l2 - l1) / (d2 * d2 - d1 * d1);
}

/**
 * % mất tốc độ của một nhóm ở `temperatureC`. Trong dữ liệu (Δ ≤ 20°C): nội suy tuyến tính.
 * Ngoài dữ liệu: L(20) + a·(Δ² − 20²), liên tục tại 20°C và tăng dần (ngoại suy, gắn cờ).
 */
function lossFor(group: HeatGroup, temperatureC: number): number {
  const above = temperatureC - group.optimumC;
  if (above <= 0) return 0;
  const last = HEAT_STEPS_C[HEAT_STEPS_C.length - 1] ?? 0;
  if (above > last) {
    const atLast = group.speedLossPct[HEAT_STEPS_C.length - 1] ?? 0;
    return atLast + quadraticCoefficient(group) * (above * above - last * last);
  }
  for (let i = 1; i < HEAT_STEPS_C.length; i += 1) {
    const lo = HEAT_STEPS_C[i - 1] ?? 0;
    const hi = HEAT_STEPS_C[i] ?? 0;
    if (above <= hi) {
      const t = (above - lo) / (hi - lo);
      return lerp(group.speedLossPct[i - 1] ?? 0, group.speedLossPct[i] ?? 0, t);
    }
  }
  return 0; // không tới được: above ∈ (0, last]
}

/** Hai nhóm kề nhau kẹp `speed` (`groups` sắp giảm dần); ngoài biên thì trả nhóm biên hai lần. */
function bracket(groups: readonly HeatGroup[], speed: number): readonly [HeatGroup, HeatGroup] {
  const first = groups[0];
  const last = groups[groups.length - 1];
  if (first === undefined || last === undefined)
    throw new Error('normalizeForHeat: bảng nhiệt rỗng');
  if (speed >= first.speedMps) return [first, first];
  if (speed <= last.speedMps) return [last, last];
  for (let i = 1; i < groups.length; i += 1) {
    const prev = groups[i - 1];
    const cur = groups[i];
    if (prev !== undefined && cur !== undefined && cur.speedMps <= speed) return [prev, cur];
  }
  return [last, last];
}

/**
 * CHƯA DÙNG TRONG ENGINE (Penn quyết định 2026-12-08, spec §3.3): mốc chạy nóng dùng thời gian
 * thật, chỉ gắn cờ. Dữ liệu El Helou là người chạy ở xứ lạnh chưa quen nóng; áp cho người đã quen
 * nóng thì hiệu chỉnh quá tay (pace quá nhanh). Hàm không được export khỏi `@run-planner/domain`;
 * giữ để T33 so với mô hình nhiệt của Daniels (VDOT O2).
 *
 * Quy một mốc chạy trong nóng về nhiệt độ tối ưu, trước khi tra VDOT.
 * Chỉ áp cho mốc từ HM trở lên; mốc ngắn hơn trả nguyên thời gian (`applied: false`).
 * Nhóm El Helou chọn theo tốc độ CHƯA hiệu chỉnh (ghi rõ ở spec §3.3).
 *
 * 1. Tốc độ marathon tương đương: VDOT của mốc → thời gian marathon cùng VDOT (bảng VDOT).
 * 2. % mất tốc độ L: nội suy tuyến tính theo nhiệt độ trong từng nhóm, rồi theo tốc độ giữa hai
 *    nhóm kề nhau; nhanh hơn P1 hoặc chậm hơn Q3 thì lấy nhóm biên.
 *    Nóng hơn tối ưu quá 20°C thì ngoại suy bậc hai, tới 32°C. Trên 25,2°C hoặc ngoại suy bậc
 *    hai thì `extrapolated: true`.
 * 3. Thời gian chuẩn = thời gian × (1 − L) (tương đương ÷ (1 + L/(1 − L))).
 * Chỉ dùng phép + − × ÷: tất định trên mọi runtime.
 */
export function normalizeForHeat(
  perf: Performance,
  conditions: HeatConditions,
): Result<HeatNormalization, HeatError> {
  const { temperatureC, heatReference } = conditions;
  if (!Number.isFinite(temperatureC)) {
    throw new RangeError('normalizeForHeat: nhiệt độ không hợp lệ');
  }
  // Kiểm bằng danh sách, không tra object: khoá như 'toString' cũng có trên mọi object.
  if (!HEAT_REFERENCES.includes(heatReference)) {
    throw new RangeError('normalizeForHeat: heatReference không hợp lệ');
  }
  const table = HEAT_TABLES[heatReference];
  if (temperatureC > HEAT_MAX_TEMPERATURE_C) return err('HEAT_BEYOND_DATA');
  const vdot = vdotFromPerformance(perf);
  if (!vdot.ok) return vdot;
  const marathonSpeedMps = 42195 / timeAtVdot(42195, vdot.value.vdot);
  if (perf.distanceM < HEAT_MIN_DISTANCE_M) {
    return ok({
      timeS: perf.timeS,
      originalTimeS: perf.timeS,
      temperatureC,
      marathonSpeedMps: Math.round(marathonSpeedMps * 1000) / 1000,
      speedLossPct: 0,
      coefficient: 0,
      extrapolated: false,
      distanceExtrapolated: false,
      applied: false,
      heatReference,
      source: table.source,
    });
  }

  const [faster, slower] = bracket(table.groups, marathonSpeedMps);
  const lossFast = lossFor(faster, temperatureC);
  const lossSlow = lossFor(slower, temperatureC);
  const lastStep = HEAT_STEPS_C[HEAT_STEPS_C.length - 1] ?? 0;
  const extrapolated =
    temperatureC > HEAT_OBSERVED_MAX_C ||
    temperatureC - faster.optimumC > lastStep ||
    temperatureC - slower.optimumC > lastStep;
  const t =
    faster === slower
      ? 0
      : (faster.speedMps - marathonSpeedMps) / (faster.speedMps - slower.speedMps);
  const lossPct = lerp(lossFast, lossSlow, t);
  const fraction = lossPct / 100;

  return ok({
    timeS: Math.round(perf.timeS * (1 - fraction) * 10) / 10,
    originalTimeS: perf.timeS,
    temperatureC,
    marathonSpeedMps: Math.round(marathonSpeedMps * 1000) / 1000,
    speedLossPct: Math.round(lossPct * 100) / 100,
    coefficient: Math.round((fraction / (1 - fraction)) * 10000) / 10000,
    extrapolated,
    distanceExtrapolated: perf.distanceM < 42195,
    applied: true,
    heatReference,
    source: table.source,
  });
}
