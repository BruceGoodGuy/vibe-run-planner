import { err, ok, type Result } from '@run-planner/contracts';
import { timeAtVdot, vdotFromPerformance, type Performance, type VdotError } from '../vdot/vdot';
import { HEAT_GROUPS, HEAT_STEPS_C, HEAT_TABLE_SOURCE, type HeatGroup } from './heat-adjustment';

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
  readonly source: typeof HEAT_TABLE_SOURCE;
}

/** Nóng hơn tối ưu quá 20°C: ngoài dữ liệu của bảng, không ngoại suy. */
export type HeatError = VdotError | 'HEAT_BEYOND_DATA';

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** % mất tốc độ của một nhóm ở `temperatureC`; `undefined` khi ngoài dữ liệu. */
function lossFor(group: HeatGroup, temperatureC: number): number | undefined {
  const above = temperatureC - group.optimumC;
  if (above <= 0) return 0;
  const last = HEAT_STEPS_C[HEAT_STEPS_C.length - 1] ?? 0;
  if (above > last) return undefined;
  for (let i = 1; i < HEAT_STEPS_C.length; i += 1) {
    const lo = HEAT_STEPS_C[i - 1] ?? 0;
    const hi = HEAT_STEPS_C[i] ?? 0;
    if (above <= hi) {
      const t = (above - lo) / (hi - lo);
      return lerp(group.speedLossPct[i - 1] ?? 0, group.speedLossPct[i] ?? 0, t);
    }
  }
  return undefined;
}

/** Hai nhóm kề nhau kẹp `speed` (HEAT_GROUPS sắp giảm dần); ngoài biên thì trả nhóm biên hai lần. */
function bracket(speed: number): readonly [HeatGroup, HeatGroup] {
  const first = HEAT_GROUPS[0];
  const last = HEAT_GROUPS[HEAT_GROUPS.length - 1];
  if (first === undefined || last === undefined)
    throw new Error('normalizeForHeat: bảng nhiệt rỗng');
  if (speed >= first.speedMps) return [first, first];
  if (speed <= last.speedMps) return [last, last];
  for (let i = 1; i < HEAT_GROUPS.length; i += 1) {
    const prev = HEAT_GROUPS[i - 1];
    const cur = HEAT_GROUPS[i];
    if (prev !== undefined && cur !== undefined && cur.speedMps <= speed) return [prev, cur];
  }
  return [last, last];
}

/**
 * Quy một mốc chạy trong nóng về nhiệt độ tối ưu (spec §2.1, §3.3, §11.2), trước khi tra VDOT.
 *
 * 1. Tốc độ marathon tương đương: VDOT của mốc → thời gian marathon cùng VDOT (bảng VDOT).
 * 2. % mất tốc độ L: nội suy tuyến tính theo nhiệt độ trong từng nhóm, rồi theo tốc độ giữa hai
 *    nhóm kề nhau; nhanh hơn P1 hoặc chậm hơn Q3 thì lấy nhóm biên.
 * 3. Thời gian chuẩn = thời gian × (1 − L) (tương đương ÷ (1 + L/(1 − L))).
 * Chỉ dùng phép + − × ÷: tất định trên mọi runtime.
 */
export function normalizeForHeat(
  perf: Performance,
  temperatureC: number,
): Result<HeatNormalization, HeatError> {
  if (!Number.isFinite(temperatureC)) {
    throw new RangeError(`normalizeForHeat: nhiệt độ không hợp lệ (${temperatureC})`);
  }
  const vdot = vdotFromPerformance(perf);
  if (!vdot.ok) return vdot;
  const marathonSpeedMps = 42195 / timeAtVdot(42195, vdot.value.vdot);

  const [faster, slower] = bracket(marathonSpeedMps);
  const lossFast = lossFor(faster, temperatureC);
  const lossSlow = lossFor(slower, temperatureC);
  if (lossFast === undefined || lossSlow === undefined) return err('HEAT_BEYOND_DATA');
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
    source: HEAT_TABLE_SOURCE,
  });
}
