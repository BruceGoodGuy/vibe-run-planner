const formatters = new Map<number, Intl.NumberFormat>();

/**
 * Định dạng số kiểu Việt Nam (`11,4`, `1.250`). Chỉ trình bày số được truyền vào,
 * không làm tròn theo nghiệp vụ: số đã tính ở domain.
 */
export function formatNumberVi(value: number, maximumFractionDigits = 1): string {
  let formatter = formatters.get(maximumFractionDigits);
  if (!formatter) {
    formatter = new Intl.NumberFormat('vi-VN', { maximumFractionDigits });
    formatters.set(maximumFractionDigits, formatter);
  }
  return formatter.format(value);
}
