import { readFileSync } from 'node:fs';
import { fitsdkDecoder } from '@run-planner/adapters';
import { buildActivityDetail } from '@run-planner/domain';
import { describe, expect, it } from 'vitest';
import { INTERVAL_STRAVA_LAPS, KM_STEPS_STRAVA_LAPS, type DisplayedLap } from './expected';

// T10, tiêu chí nghiệm thu: file FIT thật (đã ẩn danh) ra đúng số app ngoài hiển thị (Strava, xem
// expected.ts), sai số chỉ do làm tròn hiển thị.

function detailOf(file: string) {
  const bytes = new Uint8Array(readFileSync(new URL(`../../fit/${file}`, import.meta.url)));
  const decoded = fitsdkDecoder().decode(bytes);
  if (!decoded.ok) throw new Error(decoded.error);
  return buildActivityDetail(decoded.value);
}

/** Hiển thị theo cách của Strava: cắt quãng đường, làm tròn giây, pace từ giây đã làm tròn. */
function asStrava(l: { distanceM: number; durationS: number; avgHr: number | null }) {
  const timeS = Math.round(l.durationS);
  return {
    km: Math.floor(l.distanceM / 10) / 100,
    timeS,
    paceS: Math.round((timeS * 1000) / l.distanceM),
    hr: l.avgHr,
  };
}

function expectMatches(file: string, shown: readonly DisplayedLap[]) {
  const { laps } = detailOf(file);
  expect(laps).toHaveLength(shown.length);
  for (const [i, want] of shown.entries()) {
    const got = asStrava(laps[i] as (typeof laps)[number]);
    expect({ lap: i, km: got.km, timeS: got.timeS, paceS: got.paceS }).toEqual({
      lap: i,
      km: want.km,
      timeS: want.timeS,
      paceS: want.paceS,
    });
    // Strava tính lại HR trung bình từ mẫu: lệch tối đa 1 bpm so với số ghi trong lap.
    expect(Math.abs((got.hr ?? 0) - want.hr)).toBeLessThanOrEqual(1);
  }
}

describe('file FIT thật so với Strava', () => {
  it('bài 10 bước × 1 km: từng lap khớp', () => {
    expectMatches('km-steps.fit', KM_STEPS_STRAVA_LAPS);
  });

  it('bài interval: từng lap khớp', () => {
    expectMatches('interval.fit', INTERVAL_STRAVA_LAPS);
  });

  it('split km nội suy khớp lap 1 km của đồng hồ trong sai số 1 s', () => {
    // Bài km-steps: mỗi bước là 1 km nên lap đồng hồ trùng mốc km.
    const { laps, kmSplits } = detailOf('km-steps.fit');
    expect(kmSplits).toHaveLength(11);
    for (const [i, split] of kmSplits.slice(0, 10).entries()) {
      expect(Math.abs(split.durationS - (laps[i]?.durationS ?? 0))).toBeLessThanOrEqual(1);
    }
  });

  it('bài interval: gộp lap theo bước, bước dài bị auto-lap cắt thì cộng lại', () => {
    const { steps } = detailOf('interval.fit');
    // 11 bước bài; lap cuối (5,93 m sau khi bấm dừng) không thuộc bước nào.
    expect(steps.map((s) => [s.stepIndex, s.lapIndices])).toEqual([
      [0, [0, 1, 2, 3]],
      [1, [4]],
      [2, [5]],
      [3, [6, 7]],
      [4, [8]],
      [5, [9, 10]],
      [6, [11]],
      [7, [12, 13]],
      [8, [14]],
      [9, [15]],
      [10, [16, 17]],
    ]);
    // Garmin tự ghi split "intervalActive" cho bước 3 là 1 500 m trong 405,274 s.
    const step3 = steps[3];
    expect(step3?.distanceM).toBeCloseTo(1500, 6);
    expect(step3?.durationS).toBeCloseTo(405.275, 2);
    // Bước hồi theo thời gian trong bài của Penn vẫn ghi "active": không phân biệt được với rep.
    expect(steps[2]).toMatchObject({ kind: 'active', durationS: 120 });
  });

  it('bài km-steps: mỗi bước trùng một lap, lap cuối sau khi hết bài không thuộc bước nào', () => {
    const { steps, laps } = detailOf('km-steps.fit');
    expect(laps).toHaveLength(11);
    expect(steps.map((s) => [s.stepIndex, s.lapIndices])).toEqual(
      Array.from({ length: 10 }, (_, i) => [i, [i]]),
    );
  });

  it('tóm tắt buổi lấy thẳng số của session', () => {
    const { summary } = detailOf('km-steps.fit');
    expect(Math.floor(summary.distanceM / 10) / 100).toBe(10.29);
    expect(Math.round(summary.timerS)).toBe(51 * 60 + 55);
    expect(summary.avgHr).toBe(173);
    expect(summary.maxHr).toBe(187);
  });
});
