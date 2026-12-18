import { describe, expect, it } from 'vitest';
import { ProfilePatchSchema, ProfileRaceSchema } from './index';

const race = {
  distanceM: 21097.5,
  date: '2027-03-14',
  startTime: '05:30',
  confirmedOn: '2026-12-17',
};

describe('ProfileRaceSchema (T60)', () => {
  it('nhận race không có tổng leo dốc', () => {
    expect(ProfileRaceSchema.safeParse(race).success).toBe(true);
    const { distanceM, date, startTime } = race;
    expect(ProfilePatchSchema.safeParse({ race: { distanceM, date, startTime } }).success).toBe(
      true,
    );
  });

  it('vẫn đọc race cũ có tổng leo dốc', () => {
    const parsed = ProfileRaceSchema.parse({ ...race, elevationGainM: 42 });
    expect(parsed.elevationGainM).toBe(42);
  });

  it('nhận mô tả nhanh độ dốc', () => {
    for (const course of ['flat', 'hilly', 'unknown'])
      expect(ProfileRaceSchema.safeParse({ ...race, course }).success).toBe(true);
    expect(ProfileRaceSchema.safeParse({ ...race, course: 'mountain' }).success).toBe(false);
  });

  it('chặn số leo dốc âm, null hoặc quá lớn', () => {
    for (const elevationGainM of [-1, null, 100_001, Number.NaN])
      expect(ProfileRaceSchema.safeParse({ ...race, elevationGainM }).success).toBe(false);
  });
});
