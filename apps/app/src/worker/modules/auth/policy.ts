/** Con số của đăng nhập (T06). Mỗi số kèm nguồn hoặc nhãn "quy tắc app". */

/** SECURITY §1: ID phiên 256 bit. */
export const SESSION_ID_BYTES = 32;
/** SECURITY §1: phiên hết hạn 30 ngày, tính từ lúc đăng nhập (không gia hạn trượt: quy tắc app). */
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
/** WebAuthn L3 §13.4.3: challenge ít nhất 16 byte; dùng 32 (mặc định của SimpleWebAuthn). */
export const CHALLENGE_BYTES = 32;
/** Khớp timeout 300 000 ms của ceremony (WebAuthn L3 khuyến nghị khi buộc xác minh người dùng). */
export const CHALLENGE_TTL_MS = 5 * 60 * 1000;
/** Quy tắc app: cập nhật "lần thấy cuối" của phiên tối đa 5 phút một lần, giảm số lần ghi D1. */
export const SESSION_TOUCH_INTERVAL_MS = 5 * 60 * 1000;
/** Quy tắc app: body API đăng nhập tối đa 16 KB (passkey JSON chỉ vài KB). */
export const AUTH_BODY_LIMIT_BYTES = 16 * 1024;
/** Quy tắc app: số lượt gần nhất hiển thị ở MSecurity. */
export const RECENT_LOGIN_LIMIT = 20;
/** Tên Relying Party hiển thị trong hộp thoại passkey của hệ điều hành. */
export const RP_NAME = 'Run Planner';
