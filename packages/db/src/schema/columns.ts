import { integer, real, text } from 'drizzle-orm/sqlite-core';

/**
 * Quy ước cột (T08, Penn duyệt 2026-12-08; ARCHITECTURE §5):
 * - id: text UUID, do port IdGenerator sinh (không dùng autoincrement để id không đoán được).
 * - thời điểm: text ISO-8601 UTC từ `Date.prototype.toISOString()`, so sánh chuỗi đúng thứ tự.
 * - ngày lịch: text `YYYY-MM-DD` (LocalDate).
 * - quãng đường, thời lượng: số thực, mét và giây (HM 21097,5 m; giây có phần lẻ). Đơn vị hiển thị
 *   (km/mile) đổi ở giao diện, không đổi dữ liệu lưu.
 * - nhịp tim, số đếm: số nguyên.
 * - JSON: text thường, repo tự JSON.parse + Zod khi đọc (dữ liệu hỏng thành lỗi, không throw).
 */
export const idColumn = () => text('id').primaryKey();
export const isoTime = (name: string) => text(name);
export const localDate = (name: string) => text(name);
export const meters = (name: string) => real(name);
export const seconds = (name: string) => real(name);
export const bpm = (name: string) => integer(name);
export const jsonText = (name: string) => text(name);
export const bool = (name: string) => integer(name, { mode: 'boolean' });
