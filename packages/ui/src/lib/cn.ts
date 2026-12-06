/**
 * Nối className, bỏ giá trị rỗng. KHÔNG gộp class trùng thuộc tính (khác tailwind-merge):
 * component không được để class gốc và class biến thể cùng đặt một thuộc tính.
 */
export function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}
