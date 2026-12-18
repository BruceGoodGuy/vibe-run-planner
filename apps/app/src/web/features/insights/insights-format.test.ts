import { describe, expect, it } from 'vitest';
import { distanceLabel, formatKm, formatRatio, formatSleep, trendText } from './insights-format';

describe('insights-format', () => {
  it('định dạng số theo kiểu Việt Nam', () => {
    expect(formatSleep(7 * 3600 + 5 * 60)).toBe('7h05');
    expect(formatKm(11.4)).toBe('11,4 km');
    expect(formatRatio(1.05)).toBe('1,05');
    expect(distanceLabel(21097.5)).toBe('HM');
    expect(distanceLabel(7000)).toBe('7 km');
  });

  it('thiếu số đo thì ghi rõ, không hiện số', () => {
    expect(trendText({ last7: null, last28: null }, String)).toEqual({
      value: 'Chưa đủ dữ liệu',
      note: 'Cần ít nhất 4 ngày có số đo trong 7 ngày trước',
    });
    expect(
      trendText(
        { last7: { mean: 50, days: 6 }, last28: { mean: 52, days: 20 } },
        (v) => `${v} bpm`,
      ),
    ).toEqual({ value: '50 bpm', note: 'TB 7 ngày trước (6 ngày đo) · TB 28 ngày trước 52 bpm' });
  });
});
