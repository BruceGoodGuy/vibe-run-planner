import { Encoder, Profile } from '@garmin/fitsdk';
import { describe, expect, it } from 'vitest';
import { decodeFit, FIT_LIMITS, fitsdkDecoder } from './decode-fit';

const START = new Date('2030-01-01T06:00:00.000Z');
const at = (s: number) => new Date(START.getTime() + s * 1000);
function mesgNum(name: string): number {
  const n = Profile.MesgNum[name];
  if (n === undefined) throw new Error(`fitsdk không có message ${name}`);
  return n;
}
const MesgNum = {
  FILE_ID: mesgNum('FILE_ID'),
  USER_PROFILE: mesgNum('USER_PROFILE'),
  DEVICE_INFO: mesgNum('DEVICE_INFO'),
  EVENT: mesgNum('EVENT'),
  RECORD: mesgNum('RECORD'),
  LAP: mesgNum('LAP'),
  SESSION: mesgNum('SESSION'),
};

interface Options {
  readonly sport?: string;
  readonly seconds?: number;
  readonly laps?: readonly Record<string, unknown>[];
  readonly events?: readonly Record<string, unknown>[];
  readonly session?: boolean;
}

/** File FIT tổng hợp: 4 m/s, có GPS, hồ sơ người dùng và thiết bị (phải bị bỏ khi giải mã). */
function encode({
  sport = 'running',
  seconds = 600,
  laps = [],
  events = [],
  session = true,
}: Options = {}): Uint8Array {
  const encoder = new Encoder();
  // Kiểu `Mesg` của fitsdk không liệt kê trường; test ghi trường theo tên trong profile FIT.
  const enc = {
    onMesg: (num: number, fields: Record<string, unknown>) => encoder.onMesg(num, fields),
    close: () => encoder.close(),
  };
  enc.onMesg(MesgNum.FILE_ID, {
    type: 'activity',
    manufacturer: 'garmin',
    product: 1,
    serialNumber: 3_456_789_012,
    timeCreated: START,
  });
  enc.onMesg(MesgNum.USER_PROFILE, { friendlyName: 'Penn', age: 30, weight: 60, gender: 'male' });
  enc.onMesg(MesgNum.DEVICE_INFO, { timestamp: START, serialNumber: 3_456_789_012 });
  enc.onMesg(MesgNum.EVENT, { timestamp: START, event: 'timer', eventType: 'start' });
  for (const e of events) enc.onMesg(MesgNum.EVENT, e);
  for (let s = 0; s <= seconds; s++) {
    enc.onMesg(MesgNum.RECORD, {
      timestamp: at(s),
      distance: s * 4,
      heartRate: 150,
      cadence: 86,
      fractionalCadence: 0.5,
      positionLat: 123_456_789,
      positionLong: 987_654_321,
    });
  }
  for (const l of laps) enc.onMesg(MesgNum.LAP, l);
  if (session) {
    enc.onMesg(MesgNum.SESSION, {
      timestamp: at(seconds),
      startTime: START,
      sport,
      totalTimerTime: seconds,
      totalElapsedTime: seconds,
      totalDistance: seconds * 4,
      avgHeartRate: 150,
      maxHeartRate: 162,
      avgCadence: 86,
      avgFractionalCadence: 0.5,
      startPositionLat: 123_456_789,
      startPositionLong: 987_654_321,
    });
  }
  return enc.close();
}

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
