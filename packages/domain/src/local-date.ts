import { LocalDateSchema, type LocalDate } from '@run-planner/contracts';

/**
 * Cộng `days` ngày (có thể âm) vào một ngày lịch. Hàm thuần, tính theo lịch UTC nên không phụ
 * thuộc múi giờ của máy chạy. Throw `RangeError` khi gọi sai (lỗi lập trình, không phải nghiệp vụ).
 */
export function addDays(date: LocalDate, days: number): LocalDate {
  if (!Number.isSafeInteger(days)) {
    throw new RangeError(`addDays: số ngày phải là số nguyên, nhận ${days}`);
  }
  const [year, month, day] = date.split('-').map(Number) as [number, number, number];
  // setUTCFullYear thay vì Date.UTC: Date.UTC hiểu năm 0–99 thành 1900–1999.
  const utc = new Date(0);
  utc.setUTCFullYear(year, month - 1, day + days);

  const result = LocalDateSchema.safeParse(utc.toISOString().slice(0, 10));
  if (!result.success) {
    throw new RangeError(`addDays: kết quả nằm ngoài khoảng 0000–9999 (${date} + ${days})`);
  }
  return result.data;
}

/** Số ngày UTC kể từ 1970-01-01 của một ngày lịch (dùng setUTCFullYear vì lý do như addDays). */
function epochDay(date: LocalDate): number {
  const [year, month, day] = date.split('-').map(Number) as [number, number, number];
  const utc = new Date(0);
  utc.setUTCFullYear(year, month - 1, day);
  return utc.getTime() / 86_400_000;
}

/** Số ngày từ `from` tới `to` (âm nếu `to` đứng trước). Hàm thuần, không phụ thuộc múi giờ. */
export function daysBetween(from: LocalDate, to: LocalDate): number {
  return epochDay(to) - epochDay(from);
}
