import { describe, expect, it } from 'vitest';
import { base32, formatRecoveryCode, newRecoveryCodeSet, parseRecoveryCode } from './recovery-code';

const counting = () => {
  let n = 0;
  return { bytes: (len: number) => Uint8Array.from({ length: len }, () => n++ % 256) };
};

describe('base32 (RFC 4648, không đệm)', () => {
  it('khớp vector chuẩn', () => {
    const enc = (s: string) => base32(new TextEncoder().encode(s));
    expect(enc('f')).toBe('MY');
    expect(enc('fooba')).toBe('MZXW6YTB');
    expect(enc('foobar')).toBe('MZXW6YTBOI');
  });
});

describe('bộ mã khôi phục', () => {
  it('10 mã, slot 01–10, cùng ID bộ, phần bí mật 26 ký tự khác nhau', () => {
    const set = newRecoveryCodeSet(counting());
    expect(set.setId).toMatch(/^[A-Z2-7]{16}$/);
    expect(set.codes.map((c) => c.slot)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    for (const c of set.codes) expect(c.secret).toMatch(/^[A-Z2-7]{26}$/);
    expect(new Set(set.codes.map((c) => c.secret)).size).toBe(10);
  });

  it('hiển thị thành 11 nhóm 4 ký tự; đọc lại đúng bộ, slot và bí mật', () => {
    const set = newRecoveryCodeSet(counting());
    const code = set.codes[9];
    if (!code) throw new Error('thiếu mã');
    const shown = formatRecoveryCode(set.setId, code);
    expect(shown).toMatch(/^[A-Z2-7]{4}(-[A-Z0-9]{4}){10}$/);
    expect(parseRecoveryCode(shown)).toEqual({
      setId: set.setId,
      slot: 10,
      secret: code.secret,
    });
  });

  it('chấp nhận chữ thường, dấu cách, gạch nối kiểu khác', () => {
    const set = newRecoveryCodeSet(counting());
    const code = set.codes[0];
    if (!code) throw new Error('thiếu mã');
    const shown = formatRecoveryCode(set.setId, code);
    const messy = ` ${shown.toLowerCase().replaceAll('-', ' ')}\n`.replace(' ', '–');
    expect(parseRecoveryCode(messy)).toEqual({ setId: set.setId, slot: 1, secret: code.secret });
  });

  it('từ chối sai độ dài, slot ngoài 01–10, ký tự ngoài Base32', () => {
    const ok = 'AAAAAAAAAAAAAAAA' + '01' + 'A'.repeat(26);
    expect(parseRecoveryCode(ok)).not.toBeNull();
    expect(parseRecoveryCode(ok.slice(1))).toBeNull();
    expect(parseRecoveryCode(ok + 'A')).toBeNull();
    expect(parseRecoveryCode('AAAAAAAAAAAAAAAA' + '00' + 'A'.repeat(26))).toBeNull();
    expect(parseRecoveryCode('AAAAAAAAAAAAAAAA' + '11' + 'A'.repeat(26))).toBeNull();
    expect(parseRecoveryCode('AAAAAAAAAAAAAAA1' + '01' + 'A'.repeat(26))).toBeNull();
    expect(parseRecoveryCode('AAAAAAAAAAAAAAAA' + '01' + 'A'.repeat(25) + '8')).toBeNull();
    expect(parseRecoveryCode('')).toBeNull();
  });
});
