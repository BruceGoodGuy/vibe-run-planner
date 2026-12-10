import type { RandomSource } from './ports';
import { RECOVERY_CODE_COUNT } from './policy';

/*
 * Định dạng mã khôi phục (schema bản 2, Penn duyệt 2026-12-10): ID bộ mã 16 ký tự Base32 (80 bit,
 * công khai, chỉ để tra cứu) + vị trí `01`–`10` + 26 ký tự Base32 bí mật (130 bit). Tổng 44 ký tự,
 * hiển thị thành 11 nhóm 4 ký tự. Chỉ phần bí mật được băm.
 */

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const SET_ID_BYTES = 10; // 80 bit = 16 ký tự
const SECRET_BYTES = 17; // 136 bit, lấy 26 ký tự đầu = 130 bit
const SECRET_CHARS = 26;
const CODE_PATTERN = /^([A-Z2-7]{16})(0[1-9]|10)([A-Z2-7]{26})$/;

/** Base32 RFC 4648 §6, chữ hoa, không đệm. */
export function base32(bytes: Uint8Array): string {
  let out = '';
  let buffer = 0;
  let bits = 0;
  for (const byte of bytes) {
    buffer = (buffer << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(buffer >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += ALPHABET[(buffer << (5 - bits)) & 31];
  return out;
}

export interface NewCode {
  readonly slot: number;
  /** Phần bí mật, chỉ giữ trong bộ nhớ tới khi trả cho người dùng một lần. */
  readonly secret: string;
}

export interface NewCodeSet {
  readonly setId: string;
  readonly codes: readonly NewCode[];
}

export function newRecoveryCodeSet(random: RandomSource): NewCodeSet {
  return {
    setId: base32(random.bytes(SET_ID_BYTES)),
    codes: Array.from({ length: RECOVERY_CODE_COUNT }, (_, i) => ({
      slot: i + 1,
      secret: base32(random.bytes(SECRET_BYTES)).slice(0, SECRET_CHARS),
    })),
  };
}

/** `ABCD-EFGH-…`: 11 nhóm 4 ký tự để dễ đọc và chép. */
export function formatRecoveryCode(setId: string, code: NewCode): string {
  const raw = `${setId}${String(code.slot).padStart(2, '0')}${code.secret}`;
  return raw.match(/.{4}/g)?.join('-') ?? raw;
}

export interface ParsedCode {
  readonly setId: string;
  readonly slot: number;
  readonly secret: string;
}

/** Bỏ mọi ký tự không phải chữ hay số, đổi chữ hoa, rồi kiểm định dạng. Sai thì `null`. */
export function parseRecoveryCode(input: string): ParsedCode | null {
  const normalized = input.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const m = normalized.match(CODE_PATTERN);
  if (!m?.[1] || !m[2] || !m[3]) return null;
  return { setId: m[1], slot: Number(m[2]), secret: m[3] };
}
