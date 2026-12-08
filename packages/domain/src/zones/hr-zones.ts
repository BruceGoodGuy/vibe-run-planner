import { err, ok, type Result } from '@run-planner/contracts';

/**
 * Vùng nhịp tim (spec §2.1). Chỉ từ HRmax ĐO ĐƯỢC hoặc LTHR, không bao giờ 220 − tuổi.
 * Có LTHR thì dùng bảng Friel (%LTHR); chỉ có HRmax thì dùng bảng Daniels (%HRmax).
 * Quyết định T12, Penn duyệt 2026-12-07.
 *
 * Nguồn (đối chiếu nguyên văn 2026-12-08):
 * - Daniels J. Daniels' Running Formula, 4th ed. Human Kinetics. E "about 65 to 79 percent of
 *   maximum heart rate"; M "about 80 to 89 percent"; T "88 to 92 percent" (cho vận động viên đã tập
 *   tốt). Sách KHÔNG cho % HRmax của I và R (chỉ mô tả "ở hoặc gần mức tối đa"), nên app không có
 *   vùng nhịp tim cho I/R: I/R luôn chấm theo pace.
 * - Friel J. "Quick Guide to Setting Zones" (TrainingPeaks, © 2009): vùng chạy theo %LTHR
 *   Z1 < 85, Z2 85–89, Z3 90–94, Z4 95–99, Z5a 100–102, Z5b 103–106, Z5c > 106. App gộp Z5a–c
 *   thành Z5 ≥ 100.
 */
export interface HrZone {
  readonly name: string;
  /** Phần trăm cận dưới/trên (null = không giới hạn). */
  readonly pctMin: number | null;
  readonly pctMax: number | null;
  /**
   * bpm nguyên, cả hai đầu tính vào dải. Daniels: cận dưới làm tròn lên, cận trên làm tròn xuống.
   * Friel: cận trên mở (`pctMax` là cận dưới của vùng sau), nên maxBpm = ceil(pctMax × ref) − 1.
   */
  readonly minBpm: number | null;
  readonly maxBpm: number | null;
  /**
   * Điều kiện sách gắn với dải này. `WELL_TRAINED_ONLY`: Daniels ghi T 88–92% HRmax cho vận động
   * viên đã tập tốt; giao diện phải nói rõ, người mới tập nên dựa vào pace T.
   */
  readonly condition: 'WELL_TRAINED_ONLY' | null;
}

export interface HrZones {
  /** Cho `trace.hr_source` (spec §10). */
  readonly basis: 'lthr' | 'hrmax';
  readonly referenceBpm: number;
  readonly source: 'friel-lthr' | 'daniels-hrmax';
  readonly zones: readonly HrZone[];
}

export type HrZoneError = 'MISSING_HR_REFERENCE';

interface ZoneDef {
  readonly name: string;
  readonly pctMin: number | null;
  readonly pctMax: number | null;
  readonly condition: HrZone['condition'];
}

export const HR_ZONE_TABLES = {
  /** Daniels: dải nguyên văn theo sách, có chồng lấn (M 80–89, T 88–92). Không có I/R. */
  'daniels-hrmax': [
    { name: 'E', pctMin: 65, pctMax: 79, condition: null },
    { name: 'M', pctMin: 80, pctMax: 89, condition: null },
    { name: 'T', pctMin: 88, pctMax: 92, condition: 'WELL_TRAINED_ONLY' },
  ],
  /** Friel: dải liền nhau, cận trên của vùng = cận dưới của vùng sau − 1 bpm. */
  'friel-lthr': [
    { name: 'Z1', pctMin: null, pctMax: 85, condition: null },
    { name: 'Z2', pctMin: 85, pctMax: 90, condition: null },
    { name: 'Z3', pctMin: 90, pctMax: 95, condition: null },
    { name: 'Z4', pctMin: 95, pctMax: 100, condition: null },
    { name: 'Z5', pctMin: 100, pctMax: null, condition: null },
  ],
} as const satisfies Record<string, readonly ZoneDef[]>;

// pct × bpm là số nguyên (chính xác); chia 100 rồi ceil/floor. Giá trị nguyên như 90 × 200 / 100
// cho đúng 180, không lệch dấu phẩy động.
const ceilPct = (pct: number, bpm: number) => Math.ceil((pct * bpm) / 100);
const floorPct = (pct: number, bpm: number) => Math.floor((pct * bpm) / 100);

const assertBpm = (label: string, bpm: number, min: number, max: number) => {
  if (!Number.isInteger(bpm) || bpm < min || bpm > max) {
    // Không nhúng giá trị: dữ liệu sức khoẻ không được lọt vào log.
    throw new RangeError(`hrZones: ${label} phải là số nguyên ${min}–${max}`);
  }
};

export function hrZones(input: {
  measuredHrMax?: number;
  lthr?: number;
}): Result<HrZones, HrZoneError> {
  if (input.lthr !== undefined) {
    const lthr = input.lthr;
    assertBpm('LTHR', lthr, 80, 220);
    const zones = HR_ZONE_TABLES['friel-lthr'].map((z): HrZone => ({
      name: z.name,
      pctMin: z.pctMin,
      pctMax: z.pctMax,
      minBpm: z.pctMin === null ? null : ceilPct(z.pctMin, lthr),
      maxBpm: z.pctMax === null ? null : ceilPct(z.pctMax, lthr) - 1,
      condition: z.condition,
    }));
    return ok({
      basis: 'lthr',
      referenceBpm: lthr,
      source: 'friel-lthr',
      zones,
    });
  }
  if (input.measuredHrMax !== undefined) {
    const hrMax = input.measuredHrMax;
    assertBpm('HRmax', hrMax, 100, 230);
    const zones = HR_ZONE_TABLES['daniels-hrmax'].map((z): HrZone => ({
      name: z.name,
      pctMin: z.pctMin,
      pctMax: z.pctMax,
      minBpm: ceilPct(z.pctMin, hrMax),
      maxBpm: floorPct(z.pctMax, hrMax),
      condition: z.condition,
    }));
    return ok({
      basis: 'hrmax',
      referenceBpm: hrMax,
      source: 'daniels-hrmax',
      zones,
    });
  }
  return err('MISSING_HR_REFERENCE');
}
