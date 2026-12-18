import { LocalDateSchema, type WorkoutTrace } from '@run-planner/contracts';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { WorkoutWhy } from './WorkoutWhy';

const trace = {
  purpose: 'long_endurance',
  secondary_purpose: 'race_specific',
  pace_source: {
    benchmark: { date: LocalDateSchema.parse('2026-12-12'), distanceM: 5000, timeS: 1265 },
    vdot: 46.8,
    vdotSource: 'daniels-gilbert-1979',
    ranges: [{ zone: 'T', pace: { fastS: 283, slowS: 294 }, source: 'vdot-o2-2026-12-07' }],
  },
  hr_source: {
    basis: 'lthr',
    referenceBpm: 170,
    source: 'friel-lthr',
    ranges: [
      {
        zone: 'E',
        hr: {
          name: 'Z1–Z2',
          pctMin: null,
          pctMax: 90,
          minBpm: null,
          maxBpm: 152,
          condition: null,
        },
      },
    ],
  },
  volume_rule: {
    weekDistanceM: 20000,
    quality: [
      {
        zone: 'T',
        distanceM: 1650,
        weekPercent: 8.25,
        maxPercent: 10,
        source: 'daniels-running-formula',
        evidence: 'app_rule',
      },
    ],
  },
  placement: {
    previousHardHours: null,
    nextHardHours: 48,
    previousLegGymHours: 72,
    nextLegGymHours: null,
  },
  rules: ['V05', 'V07', 'V14'],
  adjustments: ['HEAVY_SPACING'],
} satisfies WorkoutTrace;

function render(trace: WorkoutTrace) {
  const root = new DOMParser().parseFromString(
    renderToStaticMarkup(<WorkoutWhy trace={trace} />),
    'text/html',
  );
  return root.querySelector('details')!;
}

describe('WorkoutWhy', () => {
  it('hiện trace trong details gập mặc định, giữ nguyên giá trị khi định dạng', () => {
    const details = render(trace);
    expect(details.open).toBe(false);
    expect(details.querySelector('summary')?.textContent).toBe(
      'Vì sao có bài này và số lấy từ đâu',
    );
    for (const value of [
      'Sức bền cho chạy dài · Thích nghi với pace đua',
      '5 km trong 21:05 ngày 12/12/2026 · VDOT 46,8',
      'T · 4:43/km–4:54/km',
      'LTHR 170 bpm',
      'Z1–Z2) · < 90% · ≤ 152 bpm',
      'T · 1,65 km · 8,25% km tuần · Ngưỡng ≤ 10%',
      'Bài nặng trước · Không có',
      'Mốc nặng tiếp theo · 48 giờ',
      'Gym chân trước · 72 giờ',
      'V05 · V07 · V14',
    ]) {
      expect(details.textContent).toContain(value);
    }
  });

  it('hiện trần thời lượng từ trace khi thiếu pace và nhịp tim', () => {
    const details = render({
      ...trace,
      pace_source: null,
      hr_source: null,
      unpaced_easy_limit: { maxDurationS: 1800, evidence: 'app_rule' },
    });
    expect(details.textContent).toContain('1.800 giây · Quy tắc app');
    expect(details.textContent).not.toContain('Nguồn pace');
    expect(details.textContent).not.toContain('Nguồn nhịp tim');
  });

  it('ghi rõ pace là ước lượng khi mốc do người dùng tự khai (T59)', () => {
    const estimated = {
      ...trace,
      pace_source: { ...trace.pace_source, basis: 'self_reported_result' as const },
    };
    expect(render(estimated).textContent).toContain(
      'Pace ước lượng từ kết quả bạn tự khai, chưa phải mốc đo bằng đồng hồ.',
    );
    expect(render(trace).textContent).not.toContain('Pace ước lượng');
  });
});
