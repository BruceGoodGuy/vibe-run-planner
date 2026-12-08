import { describe, expect, it } from 'vitest';
import { LocalDateSchema, type LocalDate } from '@run-planner/contracts';
import { addDays, daysBetween } from './local-date';

const d = (s: string): LocalDate => LocalDateSchema.parse(s);

describe('addDays', () => {
  it('cộng ngày trong cùng tháng', () => {
    expect(addDays(d('2026-12-17'), 3)).toBe('2026-12-20');
  });

  it('qua tháng và qua năm', () => {
    expect(addDays(d('2026-12-30'), 3)).toBe('2027-01-02');
  });

  it('trừ ngày khi số âm', () => {
    expect(addDays(d('2026-03-01'), -1)).toBe('2026-02-28');
  });

  it('tính đúng năm nhuận', () => {
    expect(addDays(d('2028-02-28'), 1)).toBe('2028-02-29');
    expect(addDays(d('2028-02-29'), 1)).toBe('2028-03-01');
  });

  it('giữ nguyên khi cộng 0', () => {
    expect(addDays(d('2026-12-17'), 0)).toBe('2026-12-17');
  });

  it('không lệch với năm có hai chữ số', () => {
    expect(addDays(d('0099-12-31'), 1)).toBe('0100-01-01');
  });

  it('tất định: cùng đầu vào luôn cùng kết quả', () => {
    const a = d('2026-12-17');
    expect(addDays(a, 10)).toBe(addDays(a, 10));
  });

  it('throw khi số ngày không phải số nguyên (lỗi lập trình)', () => {
    expect(() => addDays(d('2026-12-17'), 1.5)).toThrow(RangeError);
    expect(() => addDays(d('2026-12-17'), Number.NaN)).toThrow(RangeError);
  });

  it('throw khi kết quả vượt năm 9999', () => {
    expect(() => addDays(d('9999-12-31'), 1)).toThrow(RangeError);
  });
});

describe('daysBetween', () => {
  it('đếm ngày giữa hai ngày, qua năm (ví dụ canvas Crazy: 19/12 → 10/01 là 22 ngày)', () => {
    expect(daysBetween(d('2026-12-19'), d('2027-01-10'))).toBe(22);
  });

  it('âm khi ngày sau đứng trước, 0 khi trùng', () => {
    expect(daysBetween(d('2027-01-10'), d('2026-12-19'))).toBe(-22);
    expect(daysBetween(d('2026-12-19'), d('2026-12-19'))).toBe(0);
  });

  it('tính đúng năm nhuận và năm hai chữ số', () => {
    expect(daysBetween(d('2028-02-28'), d('2028-03-01'))).toBe(2);
    expect(daysBetween(d('0099-12-31'), d('0100-01-01'))).toBe(1);
  });

  it('ngược với addDays', () => {
    const a = d('2026-12-08');
    for (const n of [-400, -1, 0, 1, 59, 366]) expect(daysBetween(a, addDays(a, n))).toBe(n);
  });
});
