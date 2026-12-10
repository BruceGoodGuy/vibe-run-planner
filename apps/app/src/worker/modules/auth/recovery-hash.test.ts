import { describe, expect, it } from 'vitest';
import { hashRecoveryCode, matchesRecoveryCode } from './recovery-hash';

describe('PBKDF2 cho mã khôi phục', () => {
  it('khớp vector PBKDF2-HMAC-SHA256 với salt 16 byte cố định', async () => {
    const record = await hashRecoveryCode('TEST-CODE', {
      bytes: (n) => Uint8Array.from({ length: n }, (_, i) => i),
    });
    expect(record).toEqual({
      // Đối chiếu với node:crypto pbkdf2Sync('TEST-CODE', salt, 10000, 32, 'sha256').
      codeHash: 'Yv5UEep5W7lme2BcfapiqwfNTg76tLcCsyyhGKsH7V4',
      salt: 'AAECAwQFBgcICQoLDA0ODw',
      iterations: 10_000,
    });
    expect(await matchesRecoveryCode('TEST-CODE', record)).toBe(true);
    expect(await matchesRecoveryCode('WRONG-CODE', record)).toBe(false);
  });

  it('lấy salt riêng mỗi lần và từ chối bản ghi sai định dạng hoặc quá trần', async () => {
    let call = 0;
    const random = { bytes: (n: number) => new Uint8Array(n).fill(++call) };
    const first = await hashRecoveryCode('TEST-CODE', random, 10_000);
    const second = await hashRecoveryCode('TEST-CODE', random, 20_000);
    expect(first.salt).not.toBe(second.salt);
    expect(first.codeHash).not.toBe(second.codeHash);
    expect(await matchesRecoveryCode('TEST-CODE', second)).toBe(true);
    expect(await matchesRecoveryCode('TEST-CODE', { ...first, salt: second.salt })).toBe(false);
    expect(await matchesRecoveryCode('TEST-CODE', { ...first, salt: 'không hợp lệ' })).toBe(false);
    expect(await matchesRecoveryCode('TEST-CODE', { ...first, iterations: 100_001 })).toBe(false);
    await expect(hashRecoveryCode('TEST-CODE', random, 100_001)).rejects.toThrow(RangeError);
  });
});
