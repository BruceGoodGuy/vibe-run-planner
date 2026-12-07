import { err, ok, type Result } from '@run-planner/contracts';

/**
 * Vùng nhịp tim (spec §2.1). Chỉ từ HRmax ĐO ĐƯỢC hoặc LTHR, không bao giờ 220 − tuổi.
 * Có LTHR thì dùng bảng Friel (%LTHR); chỉ có HRmax thì dùng bảng Daniels (%HRmax).
 * Quyết định T12, Penn duyệt 2026-12-07.
 *
 * Nguồn:
 * - Daniels J. Daniels' Running Formula, 3rd ed. Human Kinetics: %HRmax cho E/M/T/I.
 *   CHƯA ĐỐI CHIẾU BẢN GỐC: số lấy theo các bản tóm tắt thứ cấp. Gắn nhãn "Quy tắc app (theo
 *   Daniels, chưa đối chiếu)" cho tới khi Penn xác nhận nguồn (science-checker T12).
 * - Friel J. The Triathlete's Training Bible: vùng chạy theo %LTHR (Z1–Z5).
 * Phần trăm ghi trong `HR_ZONE_TABLES`; science-checker đối chiếu với sách.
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
   * Được chấm bài theo nhịp tim ở vùng này không. Daniels I: KHÔNG (nhịp tim trễ, rep 3–5 phút
   * hiếm khi lên 98% HRmax; chấm I/R theo pace). Penn duyệt 2026-12-07.
   */
  readonly gradeByHr: boolean;
}

export interface HrZones {
  /** Cho `trace.hr_source` (spec §10). */
  readonly basis: 'lthr' | 'hrmax';
  readonly referenceBpm: number;
  readonly source: 'friel-lthr' | 'daniels-hrmax';
  /**
   * true: bảng chưa đối chiếu bản gốc, giao diện ghi "Quy tắc app (theo Daniels, chưa đối chiếu)".
   */
  readonly unverifiedSource: boolean;
  readonly zones: readonly HrZone[];
}

export type HrZoneError = 'MISSING_HR_REFERENCE';

interface ZoneDef {
  readonly name: string;
  readonly pctMin: number | null;
  readonly pctMax: number | null;
}

export const HR_ZONE_TABLES = {
  /** Daniels: dải theo sách, có chồng lấn (M 80–90, T 88–92). */
  'daniels-hrmax': [
    { name: 'E', pctMin: 65, pctMax: 79 },
    { name: 'M', pctMin: 80, pctMax: 90 },
    { name: 'T', pctMin: 88, pctMax: 92 },
    { name: 'I', pctMin: 98, pctMax: 100 },
  ],
  /** Friel: dải liền nhau, cận trên của vùng = cận dưới của vùng sau − 1 bpm. */
  'friel-lthr': [
    { name: 'Z1', pctMin: null, pctMax: 85 },
    { name: 'Z2', pctMin: 85, pctMax: 90 },
    { name: 'Z3', pctMin: 90, pctMax: 95 },
    { name: 'Z4', pctMin: 95, pctMax: 100 },
    { name: 'Z5', pctMin: 100, pctMax: null },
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
      gradeByHr: true,
    }));
    return ok({
      basis: 'lthr',
      referenceBpm: lthr,
      source: 'friel-lthr',
      unverifiedSource: false,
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
      gradeByHr: z.name !== 'I',
    }));
    return ok({
      basis: 'hrmax',
      referenceBpm: hrMax,
      source: 'daniels-hrmax',
      unverifiedSource: true,
      zones,
    });
  }
  return err('MISSING_HR_REFERENCE');
}
