/**
 * Kết quả của thao tác nghiệp vụ. Lỗi nghiệp vụ trả về `err`, chỉ throw cho lỗi lập trình
 * (ARCHITECTURE §6). Đặt ở contracts để domain, service và adapters cùng dùng.
 */
export type Result<T, E> =
  { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: E };

export const ok = <T>(value: T): Result<T, never> => ({ ok: true, value });

export const err = <E>(error: E): Result<never, E> => ({ ok: false, error });
