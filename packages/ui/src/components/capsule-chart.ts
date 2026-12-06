/** Kiểu dữ liệu và mô tả cho trình đọc màn hình của CapsuleBarChart (tách khỏi file component cho fast refresh). */
export type CapsuleBarKind = 'done' | 'planned' | 'rest';

export type CapsuleBar = {
  /** Nhãn trục, ví dụ `T2`. */
  label: string;
  /** Giá trị dùng để tính chiều cao cột (đã tính sẵn ở domain). */
  value: number;
  /** Chữ in trong đỉnh cột, đã định dạng kiểu Việt (`11,4`, `55'`). */
  valueText: string;
  /** `done`: đã chạy (cột đặc); `planned`: kế hoạch (nét đứt); `rest`: nghỉ (chấm xám). */
  kind: CapsuleBarKind;
  isToday?: boolean;
  /** Chỉ số cao nhất: gắn thoi lime trên đỉnh. */
  isPeak?: boolean;
  /** Mô tả cho trình đọc màn hình thay cho mô tả tự sinh, ví dụ `hôm nay threshold 55 phút`. */
  srText?: string;
};

function describeBar(bar: CapsuleBar, unit: string | undefined): string {
  if (bar.srText) return `${bar.label} ${bar.srText}`;
  const today = bar.isToday ? ' (hôm nay)' : '';
  if (bar.kind === 'rest' || bar.value <= 0) return `${bar.label}${today} nghỉ`;
  const amount = unit ? `${bar.valueText} ${unit}` : bar.valueText;
  const verb = bar.kind === 'done' ? 'đã chạy' : 'kế hoạch';
  return `${bar.label}${today} ${verb} ${amount}`;
}

/** Mô tả số liệu cho trình đọc màn hình, ví dụ `Km theo ngày: T2 nghỉ; T3 đã chạy 11,4 km`. */
export function capsuleChartLabel(title: string, bars: CapsuleBar[], unit?: string): string {
  return `${title}: ${bars.map((b) => describeBar(b, unit)).join('; ')}`;
}
