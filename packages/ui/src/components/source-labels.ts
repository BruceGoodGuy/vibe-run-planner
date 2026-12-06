/**
 * Nguồn của một số liệu (DESIGN.md §2, bắt buộc bên cạnh mỗi số liệu):
 * - `garmin`: số đo từ đồng hồ;
 * - `app` / `formula`: số do code tính;
 * - `rule`: ngưỡng app tự đặt;
 * - `ai`: nội dung AI viết, chỉ cho nhận xét, không cho con số.
 */
export type DataSource = 'garmin' | 'app' | 'formula' | 'rule' | 'ai';

export const SOURCE_LABELS: Record<DataSource, string> = {
  garmin: 'Garmin',
  app: 'Tính trong app',
  formula: 'Công thức trong app',
  rule: 'Quy tắc app',
  ai: 'AI',
};
