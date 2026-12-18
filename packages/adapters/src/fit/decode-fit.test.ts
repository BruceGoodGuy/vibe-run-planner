import { CrcCalculator } from '@garmin/fitsdk';
import { describe, expect, it } from 'vitest';
import { decodeFit, decodeFitWithRoute, FIT_LIMITS, fitsdkDecoder } from './decode-fit';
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

  it('decodeFitWithRoute đổi semicircle sang độ, activity vẫn không có GPS (T67)', () => {
    const result = decodeFitWithRoute(encode({ seconds: 120 }));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(JSON.stringify(result.value.activity)).not.toContain('position');
    expect(result.value.positions.length).toBeGreaterThan(0);
    const [first] = result.value.positions;
    expect(first?.lat).toBeCloseTo((123_456_789 * 180) / 2 ** 31, 9);
    expect(first?.lon).toBeCloseTo((987_654_321 * 180) / 2 ** 31, 9);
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

  it('record thiếu nhịp tim hoặc cadence thì để null', () => {
    const bytes = encode({
      seconds: 10,
      record: (s) => (s === 5 ? { heartRate: undefined, cadence: undefined } : {}),
    });
    const result = decodeFit(bytes);
    expect(result.ok && result.value.records[5]).toEqual({
      t: 5,
      distanceM: 20,
      hr: null,
      cadenceSpm: null,
    });
  });

  it('session thiếu tổng thời gian: khung giờ lấy theo mốc ghi session', () => {
    const result = decodeFit(
      encode({ seconds: 300, sessionFields: { totalElapsedTime: undefined } }),
    );
    expect(result.ok && result.value.session.elapsedS).toBe(300);
    expect(result.ok && result.value.records).toHaveLength(301);
  });

  it('file nhiều session: chỉ giữ dữ liệu trong khung giờ của session chạy', () => {
    // Sau buổi chạy 300 s là 100 s đạp xe; record, lap, event của phần đạp xe phải bị bỏ.
    const extra = [
      { name: 'EVENT', fields: { timestamp: at(350), event: 'timer', eventType: 'stopAll' } },
      { name: 'RECORD', fields: { timestamp: at(360), distance: 5000, heartRate: 120 } },
      {
        name: 'LAP',
        fields: { timestamp: at(400), startTime: at(310), totalTimerTime: 90, intensity: 'active' },
      },
      {
        name: 'SESSION',
        fields: {
          timestamp: at(400),
          startTime: at(310),
          sport: 'cycling',
          totalTimerTime: 90,
          totalElapsedTime: 90,
        },
      },
    ];
    const result = decodeFit(encode({ seconds: 300, extra }));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.records).toHaveLength(301);
    expect(result.value.records.at(-1)?.t).toBe(300);
    expect(result.value.laps).toEqual([]);
    expect(result.value.timerEvents).toEqual([{ t: 0, type: 'start' }]);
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

  it('cấu trúc sai nhưng CRC đúng: dùng kiểu message chưa định nghĩa', () => {
    const bad = good.slice();
    const headerSize = bad[0] ?? 14;
    const dataEnd = headerSize + new DataView(bad.buffer).getUint32(4, true);
    // Record đầu tiên vốn là định nghĩa; đổi thành dữ liệu của kiểu local 15 chưa từng định nghĩa.
    bad[headerSize] = 0x0f;
    const crc = CrcCalculator.calculateCRC(bad, 0, dataEnd);
    bad[dataEnd] = crc & 0xff;
    bad[dataEnd + 1] = crc >> 8;
    expect(decodeFit(bad)).toEqual({ ok: false, error: 'fit_decode_failed' });
  });

  it('nhiều message hr kèm mảng: không gộp nhịp tim nên không phình bộ nhớ', () => {
    // PoC review T10: với mergeHeartRates, 3 000 message như vầy làm heap lên ~244 MB.
    const extra = Array.from({ length: 3_000 }, (_, i) => ({
      name: 'HR',
      fields: {
        timestamp: at(i % 60),
        // Khác nhịp tim của record (150): nếu bị gộp thì record sẽ đổi.
        filteredBpm: Array.from({ length: 8 }, () => 99),
        eventTimestamp: Array.from({ length: 8 }, (_, k) => i * 10 + k * 5),
      },
    }));
    const result = decodeFit(encode({ seconds: 60, extra }));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.records).toHaveLength(61);
    expect(result.value.records.every((r) => r.hr === 150)).toBe(true);
  });

  it('quá trần số message thì dừng giải mã', () => {
    const bytes = encode({ seconds: FIT_LIMITS.maxMessages });
    expect(bytes.byteLength).toBeLessThanOrEqual(FIT_LIMITS.maxBytes);
    expect(decodeFit(bytes)).toEqual({ ok: false, error: 'fit_too_many_messages' });
  }, 30_000);
});
