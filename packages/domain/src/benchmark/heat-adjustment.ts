/**
 * Bảng hiệu chỉnh nhiệt (spec §3.3, §11.2). QUY TẮC APP suy từ nghiên cứu, không phải số liệu
 * gốc; giao diện phải ghi như vậy. Penn duyệt 2026-12-07 (T12).
 *
 * Nguồn: El Helou N và cộng sự. Impact of environmental parameters on marathon running
 * performance. PLoS ONE 2012;7(5):e37407. https://doi.org/10.1371/journal.pone.0037407
 * Supplementary Table S3 ("Optimal temperatures for maximal running speeds of each level of
 * performance, with speed losses associated with each temperature increase"), cột Men và Women.
 * Đối chiếu lại file DOCX gốc ngày 2026-12-08: mọi số khớp.
 *
 * Lưu ý khi diễn giải:
 * - Số trong Table S3 là đầu ra của mô hình bậc hai tác giả khớp (speed theo nhiệt độ), không phải
 *   số đo trực tiếp. Nhiệt độ thực đo trong dữ liệu chỉ từ 1,7°C tới 25,2°C (Results).
 * - Bảng nam có % mất tốc độ lớn hơn ở nhóm chậm; bảng nữ gần như bằng nhau giữa các nhóm. Tác giả
 *   KHÔNG kết luận người chậm bị ảnh hưởng nhiều hơn ("at a population level, temperature causes its
 *   full effect whatever the initial capacity"). App chỉ dùng số của bảng, không diễn giải thêm.
 * - Dữ liệu marathon: áp cho HM là ngoại suy theo cự ly; mốc ngắn hơn HM không hiệu chỉnh.
 *
 * Mỗi nhóm: tốc độ marathon (m/s) ở nhiệt độ tối ưu, nhiệt độ tối ưu (°C) và % mất tốc độ khi nóng
 * hơn tối ưu 0, 5, 10, 15, 20°C. Phía lạnh hơn tối ưu không hiệu chỉnh.
 */

/**
 * Bộ số liệu tham chiếu người dùng tự chọn (bài báo chỉ có hai cột nam/nữ). Không có giá trị mặc
 * định: app không tự giả định (Penn duyệt 2026-12-08, thiết kế cho nhiều người dùng).
 */
export type HeatReference = 'men' | 'women';

export const HEAT_REFERENCES: readonly HeatReference[] = ['men', 'women'];

export type HeatTableSource = 'el-helou-2012-table-s3-men' | 'el-helou-2012-table-s3-women';

export const HEAT_STEPS_C = [0, 5, 10, 15, 20] as const;

/**
 * Nhiệt độ cao nhất thực đo trong dữ liệu El Helou: 25,2°C (Boston 2004), ghi ở phần Results và
 * Table 1 (Boston: min 8,0, max 25,2). Phần Discussion lại ghi Boston 2004 là 22,5°C; app theo
 * Results và Table 1 vì đó là số liệu. Nóng hơn mức này là ngoài dữ liệu đo: gắn
 * cờ `extrapolated` dù còn trong 20°C trên tối ưu.
 */
export const HEAT_OBSERVED_MAX_C = 25.2;

/**
 * Trần ngoại suy của `normalizeForHeat` (quy tắc app, chưa dùng trong engine). Ngưỡng chặn mốc
 * của engine là `BENCHMARK_RULES.maxUsableTemperatureC` (validity.ts).
 */
export const HEAT_MAX_TEMPERATURE_C = 32;

/**
 * Chỉ hiệu chỉnh mốc từ half marathon trở lên (Penn duyệt 2026-12-07, sau science-checker T12):
 * dữ liệu là marathon, áp cho bài 12–30 phút làm VDOT tăng tới 10–20 đơn vị. Mốc ngắn hơn dùng
 * thời gian thật, chỉ gắn cờ nóng; không chắc thì pace nghiêng về chậm. Quy tắc app.
 */
export const HEAT_MIN_DISTANCE_M = 21097.5;

export interface HeatGroup {
  readonly level: 'P1' | 'Q1' | 'Median' | 'Q3';
  readonly speedMps: number;
  readonly optimumC: number;
  /** % mất tốc độ tại tối ưu + HEAT_STEPS_C. */
  readonly speedLossPct: readonly [number, number, number, number, number];
}

export interface HeatTable {
  readonly source: HeatTableSource;
  /** Sắp theo tốc độ giảm dần. */
  readonly groups: readonly HeatGroup[];
}

/** Số chép nguyên văn từ Table S3. */
export const HEAT_TABLES: Readonly<Record<HeatReference, HeatTable>> = {
  men: {
    source: 'el-helou-2012-table-s3-men',
    groups: [
      { level: 'P1', speedMps: 4.36, optimumC: 3.81, speedLossPct: [0, 0.36, 1.44, 3.29, 6] },
      { level: 'Q1', speedMps: 3.32, optimumC: 6.02, speedLossPct: [0, 0.82, 3.38, 7.93, 15.03] },
      {
        level: 'Median',
        speedMps: 2.96,
        optimumC: 6.24,
        speedLossPct: [0, 0.95, 3.91, 9.26, 17.73],
      },
      { level: 'Q3', speedMps: 2.62, optimumC: 7.42, speedLossPct: [0, 1.12, 4.61, 11.01, 21.42] },
    ],
  },
  women: {
    source: 'el-helou-2012-table-s3-women',
    groups: [
      { level: 'P1', speedMps: 3.78, optimumC: 9.91, speedLossPct: [0, 0.75, 3.06, 7.16, 13.47] },
      { level: 'Q1', speedMps: 2.93, optimumC: 6.85, speedLossPct: [0, 0.63, 2.58, 6, 11.18] },
      {
        level: 'Median',
        speedMps: 2.65,
        optimumC: 6.75,
        speedLossPct: [0, 0.7, 2.84, 6.63, 12.43],
      },
      { level: 'Q3', speedMps: 2.39, optimumC: 7.35, speedLossPct: [0, 0.77, 3.14, 7.35, 13.85] },
    ],
  },
};
