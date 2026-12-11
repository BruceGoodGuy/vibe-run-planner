import { describe, expect, it } from 'vitest';
import { decodeFit, FIT_LIMITS, fitsdkDecoder } from './decode-fit';
import {
  encodeSyntheticRun as encode,
  SYNTHETIC_FIT_START as START,
  syntheticAt as at,
} from './synthetic-fit';

describe('decodeFit · file hợp lệ', () => {
  it('đổi session và record sang mét, giây, bước/phút', () => {
    const result = decodeFit(encode({ seconds: 600 }));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const fit = result.value;
    expect(fit.session).toEqual({
      startAt: '2030-01-01T06:00:00.000Z',
      timerS: 600,
      elapsedS: 600,
      distanceM: 2400,
      avgHr: 150,
      maxHr: 162,
      // FIT ghi 86,5 strides/min cho một chân → 173 bước/phút.
      avgCadenceSpm: 173,
    });
    expect(fit.records).toHaveLength(601);
    expect(fit.records[100]).toEqual({ t: 100, distanceM: 400, hr: 150, cadenceSpm: 173 });
    expect(fit.timerEvents).toEqual([{ t: 0, type: 'start' }]);
  });

  it('không còn GPS, serial, hồ sơ người dùng trong kết quả', () => {
    const result = decodeFit(encode());
    const text = JSON.stringify(result);
    for (const leaked of ['position', 'serial', 'Penn', 'weight', 'friendlyName', '123456789']) {
      expect(text).not.toContain(leaked);
    }
  });

  it('lap của bài workout giữ intensity và bước bài', () => {
    const laps = [
      {
        timestamp: at(200),
        startTime: START,
        totalTimerTime: 200,
        totalElapsedTime: 200,
        totalDistance: 800,
        avgHeartRate: 170,
        maxHeartRate: 178,
        avgCadence: 90,
        intensity: 'active',
        wktStepIndex: 1,
      },
      {
        timestamp: at(290),
        startTime: at(200),
        totalTimerTime: 90,
        totalElapsedTime: 90,
        totalDistance: 200,
        intensity: 'recovery',
        wktStepIndex: 2,
      },
    ];
    const result = decodeFit(encode({ seconds: 290, laps }));
    expect(result.ok && result.value.laps).toEqual([
      {
        startAt: '2030-01-01T06:00:00.000Z',
        timerS: 200,
        elapsedS: 200,
        distanceM: 800,
        avgHr: 170,
        maxHr: 178,
        avgCadenceSpm: 180,
        intensity: 'active',
        wktStepIndex: 1,
      },
      {
        startAt: '2030-01-01T06:03:20.000Z',
        timerS: 90,
        elapsedS: 90,
        distanceM: 200,
        avgHr: null,
        maxHr: null,
        avgCadenceSpm: null,
        intensity: 'recovery',
        wktStepIndex: 2,
      },
    ]);
  });

  it('đổi sự kiện timer sang start/stop, bỏ sự kiện khác', () => {
    const events = [
      { timestamp: at(100), event: 'timer', eventType: 'stopAll' },
      { timestamp: at(160), event: 'timer', eventType: 'start' },
      { timestamp: at(200), event: 'lap', eventType: 'stop' },
    ];
    const result = decodeFit(encode({ seconds: 300, events }));
    expect(result.ok && result.value.timerEvents).toEqual([
      { t: 0, type: 'start' },
      { t: 100, type: 'stop' },
      { t: 160, type: 'start' },
    ]);
  });

  it('fitsdkDecoder bọc cùng hàm', () => {
    const bytes = encode();
    expect(fitsdkDecoder().decode(bytes)).toEqual(decodeFit(bytes));
  });
});

describe('decodeFit · file hỏng hoặc không đúng loại', () => {
  const good = encode({ seconds: 120 });

  it('0 byte', () => {
    expect(decodeFit(new Uint8Array(0))).toEqual({ ok: false, error: 'fit_invalid_header' });
  });

  it('header sai chữ ký .FIT', () => {
    const bad = good.slice();
    bad[8] = 0x58; // '.FIT' → 'XFIT'
    expect(decodeFit(bad)).toEqual({ ok: false, error: 'fit_invalid_header' });
  });

  it('cắt cụt', () => {
    expect(decodeFit(good.slice(0, good.byteLength - 200))).toEqual({
      ok: false,
      error: 'fit_truncated',
    });
    expect(decodeFit(good.slice(0, 20))).toEqual({ ok: false, error: 'fit_truncated' });
  });

  it('lật một byte dữ liệu: CRC sai', () => {
    const bad = good.slice();
    const i = Math.floor(bad.byteLength / 2);
    bad[i] = (bad[i] ?? 0) ^ 0xff;
    expect(decodeFit(bad)).toEqual({ ok: false, error: 'fit_crc_mismatch' });
  });

  it('quá 10 MiB thì từ chối trước khi giải mã', () => {
    expect(decodeFit(new Uint8Array(FIT_LIMITS.maxBytes + 1))).toEqual({
      ok: false,
      error: 'fit_too_large',
    });
  });

  it('không có session', () => {
    expect(decodeFit(encode({ session: false }))).toEqual({ ok: false, error: 'fit_no_session' });
  });

  it('không phải chạy bộ', () => {
    expect(decodeFit(encode({ sport: 'cycling' }))).toEqual({
      ok: false,
      error: 'fit_not_running',
    });
  });

  it('quá trần số message thì dừng giải mã', () => {
    const bytes = encode({ seconds: FIT_LIMITS.maxMessages });
    expect(bytes.byteLength).toBeLessThanOrEqual(FIT_LIMITS.maxBytes);
    expect(decodeFit(bytes)).toEqual({ ok: false, error: 'fit_too_many_messages' });
  }, 30_000);
});
