import { describe, expect, it } from 'vitest';
import { formatDate, formatDayMonth, formatLoginTime } from './format';

describe('định dạng ngày', () => {
  it('ngày/tháng/năm theo giờ Việt Nam', () => {
    // 17:30 UTC ngày 31/12 là 00:30 ngày 01/01 ở Việt Nam.
    expect(formatDate('2026-12-31T17:30:00Z')).toBe('01/01/2027');
    expect(formatDate('2026-12-17T00:00:00Z')).toBe('17/12/2026');
  });

  it('ngày/tháng dùng dấu gạch chéo, không phải gạch ngang', () => {
    expect(formatDayMonth('2027-01-07T03:00:00Z')).toBe('07/01');
    expect(formatDayMonth('2026-12-31T17:30:00Z')).toBe('01/01');
  });

  it('nhật ký dùng giờ Việt Nam theo đồng hồ 24 giờ', () => {
    expect(formatLoginTime('2026-12-16T23:05:00Z')).toBe('17/12 06:05');
    expect(formatLoginTime('2026-12-31T17:00:00Z')).toBe('01/01 00:00');
  });
});
