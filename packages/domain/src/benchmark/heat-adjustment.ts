/**
 * Bảng hiệu chỉnh nhiệt (spec §3.3, §11.2). QUY TẮC APP suy từ nghiên cứu, không phải số liệu
 * gốc; giao diện phải ghi như vậy. Penn duyệt 2026-12-07 (T12).
 *
 * Nguồn: El Helou N và cộng sự. Impact of environmental parameters on marathon running
 * performance. PLoS ONE 2012;7(5):e37407, Supplementary Table S3 ("Optimal temperatures for
 * maximal running speeds of each level of performance, with speed losses associated with each
 * temperature increase"), số liệu NAM. Dữ liệu marathon: áp cho HM là ngoại suy theo
 * cự ly; mốc ngắn hơn HM không hiệu chỉnh (`HEAT_MIN_DISTANCE_M`).
 *
 * Mỗi nhóm: tốc độ marathon trung bình (m/s) ở nhiệt độ tối ưu, nhiệt độ tối ưu (°C) và tỉ lệ
 * mất tốc độ (%) khi nóng hơn tối ưu 0, 5, 10, 15, 20°C. Phía lạnh hơn tối ưu không hiệu chỉnh.
 */
export const HEAT_TABLE_SOURCE = 'el-helou-2012-table-s3-men' as const;

export const HEAT_STEPS_C = [0, 5, 10, 15, 20] as const;

/**
 * Trần ngoại suy (Penn duyệt 2026-12-07): nóng hơn thì mốc không dùng được. Dữ liệu gốc cao nhất
 * 25,2°C (Boston 2004).
 */
export const HEAT_MAX_TEMPERATURE_C = 32;

/**
 * Chỉ hiệu chỉnh mốc từ half marathon trở lên (Penn duyệt 2026-12-07, sau science-checker T12):
 * dữ liệu là marathon, áp cho bài 12–30 phút làm VDOT tăng tới 10–20 đơn vị. Mốc ngắn hơn dùng
 * thời gian thật, chỉ gắn cờ nóng; không chắc thì pace nghiêng về chậm.
 */
export const HEAT_MIN_DISTANCE_M = 21097.5;

export interface HeatGroup {
  readonly level: 'P1' | 'Q1' | 'Median' | 'Q3';
  readonly speedMps: number;
  readonly optimumC: number;
  /** % mất tốc độ tại tối ưu + HEAT_STEPS_C. */
  readonly speedLossPct: readonly [number, number, number, number, number];
}

/** Sắp theo tốc độ giảm dần. Số chép nguyên văn từ Table S3 (cột Men). */
export const HEAT_GROUPS: readonly HeatGroup[] = [
  { level: 'P1', speedMps: 4.36, optimumC: 3.81, speedLossPct: [0, 0.36, 1.44, 3.29, 6] },
  { level: 'Q1', speedMps: 3.32, optimumC: 6.02, speedLossPct: [0, 0.82, 3.38, 7.93, 15.03] },
  { level: 'Median', speedMps: 2.96, optimumC: 6.24, speedLossPct: [0, 0.95, 3.91, 9.26, 17.73] },
  { level: 'Q3', speedMps: 2.62, optimumC: 7.42, speedLossPct: [0, 1.12, 4.61, 11.01, 21.42] },
];
