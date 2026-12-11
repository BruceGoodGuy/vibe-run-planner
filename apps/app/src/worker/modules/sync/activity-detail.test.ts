import { fitsdkDecoder } from '@run-planner/adapters';
import { encodeSyntheticRun, syntheticAt } from '@run-planner/adapters/testing';
import { ok, type FitActivity } from '@run-planner/contracts';
import { describe, expect, it } from 'vitest';
import { createLogger } from '../../lib/log';
import { createActivityDetailReader } from './activity-detail';
import type { FitDecoder } from './ports';

// Chạy trong workerd: chứng minh fitsdk giải mã được trên runtime Workers thật.

function capture() {
  const lines: string[] = [];
  return { lines, log: createLogger('req-test', (line) => lines.push(line)) };
}

describe('createActivityDetailReader (workerd, fitsdk thật)', () => {
  it('file chạy đều 4 m/s trong 1100 s: 4 km 4:10/km và đoạn lẻ 400 m', () => {
    const { log, lines } = capture();
    const reader = createActivityDetailReader({ fit: fitsdkDecoder(), log });
    const result = reader.read(encodeSyntheticRun({ seconds: 1100 }));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const { summary, kmSplits } = result.value;
    // 1100 s / 4,4 km = 250 s/km.
    expect(summary).toMatchObject({ distanceM: 4400, timerS: 1100, paceSPerKm: 250 });
    expect(kmSplits.map((k) => [k.km, k.distanceM, k.durationS, k.partial])).toEqual([
      [1, 1000, 250, false],
      [2, 1000, 250, false],
      [3, 1000, 250, false],
      [4, 1000, 250, false],
      [5, 400, 100, true],
    ]);
    expect(kmSplits[0]).toMatchObject({ avgHr: 150, avgCadenceSpm: 173 });
    expect(lines).toEqual([]);
  });

  it('bài interval: lap theo intensity, gộp thành bước bài', () => {
    const lap = (from: number, to: number, intensity: string, step: number) => ({
      timestamp: syntheticAt(to),
      startTime: syntheticAt(from),
      totalTimerTime: to - from,
      totalElapsedTime: to - from,
      totalDistance: (to - from) * 4,
      intensity,
      wktStepIndex: step,
    });
    const laps = [
      lap(0, 300, 'warmup', 0),
      lap(300, 500, 'active', 1),
      lap(500, 590, 'recovery', 2),
      lap(590, 790, 'active', 1),
      lap(790, 1000, 'cooldown', 3),
    ];
    const reader = createActivityDetailReader({ fit: fitsdkDecoder(), log: capture().log });
    const result = reader.read(encodeSyntheticRun({ seconds: 1000, laps }));
    expect(result.ok && result.value.steps.map((s) => [s.stepIndex, s.kind])).toEqual([
      [0, 'warmup'],
      [1, 'active'],
      [2, 'recovery'],
      [1, 'active'],
      [3, 'cooldown'],
    ]);
    expect(result.ok && result.value.laps[1]).toMatchObject({
      kind: 'active',
      distanceM: 800,
      durationS: 200,
      paceSPerKm: 250,
    });
  });

  it('file hỏng: trả mã lỗi, log chỉ có mã và kích thước', () => {
    const { log, lines } = capture();
    const reader = createActivityDetailReader({ fit: fitsdkDecoder(), log });
    const bytes = encodeSyntheticRun({ seconds: 60 });
    const result = reader.read(bytes.slice(0, bytes.byteLength - 50));
    expect(result).toEqual({ ok: false, error: 'fit_truncated' });
    expect(lines).toHaveLength(1);
    const line = JSON.parse(lines[0] ?? '{}') as Record<string, unknown>;
    expect(line).toEqual({
      code: 'fit_truncated',
      bytes: bytes.byteLength - 50,
      level: 'warn',
      event: 'fit_rejected',
      requestId: 'req-test',
    });
  });

  it('kết quả không qua schema thì trả detail_invalid, không trả số sai', () => {
    const broken: FitActivity = {
      session: {
        startAt: '2030-01-01T06:00:00.000Z',
        timerS: 600,
        elapsedS: 600,
        distanceM: 2000,
        // Bộ giải mã giả trả nhịp tim ngoài dải; domain chép nguyên nên schema đầu ra phải chặn.
        avgHr: 999,
        maxHr: null,
        avgCadenceSpm: null,
      },
      laps: [],
      records: [],
      timerEvents: [],
    };
    const fake: FitDecoder = { decode: () => ok(broken) };
    const { log, lines } = capture();
    const result = createActivityDetailReader({ fit: fake, log }).read(new Uint8Array(1));
    expect(result).toEqual({ ok: false, error: 'detail_invalid' });
    expect(lines.map((l) => (JSON.parse(l) as { event: string }).event)).toEqual([
      'activity_detail_invalid',
    ]);
  });
});
