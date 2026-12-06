import { describe, expect, it } from 'vitest';
import { formatNumberVi } from './format';

describe('formatNumberVi', () => {
  it('dùng dấu phẩy thập phân và dấu chấm hàng nghìn', () => {
    expect(formatNumberVi(11.4)).toBe('11,4');
    expect(formatNumberVi(1250)).toBe('1.250');
    expect(formatNumberVi(38)).toBe('38');
  });

  it('giới hạn số chữ số thập phân theo tham số', () => {
    expect(formatNumberVi(21.0975, 2)).toBe('21,1');
    expect(formatNumberVi(21.0975, 3)).toBe('21,098');
  });
});
