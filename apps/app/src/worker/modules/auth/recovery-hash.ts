import type { NewRecoveryCode } from '@run-planner/contracts';
import { base64url, secretEquals } from './crypto';
import type { RandomSource } from './ports';

const SALT_BYTES = 16;
const HASH_BITS = 256;
// Mã có 130 bit ngẫu nhiên. Dùng mức đã đo cục bộ cho mã mới, đọc số vòng riêng của mã đã lưu.
export const DEFAULT_ITERATIONS = 10_000;
// Trần PBKDF2 của Workers để chặn giá trị quá lớn khi đọc lại mã đã lưu.
const MAX_ITERATIONS = 100_000;

const validIterations = (n: number) => Number.isInteger(n) && n > 0 && n <= MAX_ITERATIONS;

async function derive(code: string, salt: Uint8Array<ArrayBuffer>, iterations: number) {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(code),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  return base64url(
    new Uint8Array(
      await crypto.subtle.deriveBits(
        { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
        key,
        HASH_BITS,
      ),
    ),
  );
}

/** Nhận phần bí mật đã chuẩn hoá; mỗi lần gọi lấy một salt 128 bit mới. */
export async function hashRecoveryCode(
  code: string,
  random: RandomSource,
  iterations = DEFAULT_ITERATIONS,
): Promise<NewRecoveryCode> {
  if (!validIterations(iterations)) throw new RangeError('Số vòng PBKDF2 không hợp lệ');
  const salt = random.bytes(SALT_BYTES);
  return { codeHash: await derive(code, salt, iterations), salt: base64url(salt), iterations };
}

/** Kiểm định dạng và chặn số vòng sai trước khi chạy WebCrypto với dữ liệu từ D1. */
export async function matchesRecoveryCode(code: string, stored: NewRecoveryCode): Promise<boolean> {
  if (
    !validIterations(stored.iterations) ||
    !/^[A-Za-z0-9_-]{22}$/.test(stored.salt) ||
    !/^[A-Za-z0-9_-]{43}$/.test(stored.codeHash)
  ) {
    return false;
  }
  const salt = Uint8Array.from(atob(stored.salt.replace(/-/g, '+').replace(/_/g, '/')), (c) =>
    c.charCodeAt(0),
  );
  return secretEquals(await derive(code, salt, stored.iterations), stored.codeHash);
}

/**
 * Bản ghi giả hợp lệ về định dạng, để luồng khôi phục chạy PBKDF2 đúng một lần cả khi không tra được
 * mã (thời gian phản hồi không cho biết bộ mã có tồn tại). Không khớp với bí mật nào.
 */
export const timingDummyCode: NewRecoveryCode = {
  codeHash: 'A'.repeat(43),
  salt: 'A'.repeat(22),
  iterations: DEFAULT_ITERATIONS,
};
