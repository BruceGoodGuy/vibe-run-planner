import { describe, expect, it } from 'vitest';
import {
  activityContext,
  parseViNumber,
  rpeText,
  shoeOption,
  shoeText,
  shortDay,
} from './checkin-text';

const shoe = {
  id: 's',
  name: 'Pegasus',
  totalM: 640_000,
  replaceAtM: 700_000,
  remainingM: 60_000,
  warn: true,
};

describe('chữ của màn check-in', () => {
  it('RPE', () => {
    expect(rpeText(null)).toBe('Chưa chọn');
    expect(rpeText(7)).toBe('7 · Nặng');
    expect(rpeText(10)).toBe('10 · Hết sức');
  });

  it('giày', () => {
    expect(shoeOption(shoe)).toBe('Pegasus · 640 km');
    expect(shoeText(shoe)).toBe('Còn 60 km tới mốc thay giày (700 km).');
    expect(shoeText({ ...shoe, totalM: 600_400, remainingM: 99_600 })).toBe(
      'Còn 99,6 km tới mốc thay giày (700 km).',
    );
    expect(shoeText({ ...shoe, totalM: 700_000, remainingM: 0 })).toBe(
      'Đã tới mốc thay giày (700 km).',
    );
    expect(shoeText({ ...shoe, totalM: 720_000, remainingM: -20_000 })).toBe(
      'Đã quá mốc thay giày (700 km) 20 km.',
    );
  });

  it('đọc số kiểu Việt Nam', () => {
    expect(parseViNumber('1.000')).toBe(1000);
    expect(parseViNumber('620,5')).toBe(620.5);
    expect(parseViNumber(' 700 ')).toBe(700);
    expect(parseViNumber('1.00')).toBeNaN();
    expect(parseViNumber('abc')).toBeNaN();
    expect(parseViNumber('')).toBeNaN();
  });

  it('ngữ cảnh buổi chạy theo giờ Việt Nam, số kiểu Việt Nam', () => {
    expect(
      activityContext({
        id: 'a',
        name: 'Test 5K',
        localDate: '2026-12-15' as never,
        startAt: '2026-12-15T14:18:00.000Z',
        distanceM: 11_400,
        durationS: 3000,
      }),
    ).toBe('Test 5K · T3 15/12 · 21:18 · 11,4 km');
    expect(shortDay('2026-12-18')).toBe('18/12');
  });
});
