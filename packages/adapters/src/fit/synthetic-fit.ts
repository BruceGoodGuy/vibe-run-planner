import { Encoder, Profile } from '@garmin/fitsdk';

/**
 * File FIT tổng hợp cho test (T10): chạy đều 4 m/s, mỗi giây một record, có cả GPS, hồ sơ người dùng
 * và serial thiết bị để test kiểm rằng giải mã bỏ hết các mục đó. Chỉ test được import
 * (luật `adapters-testing-only-in-tests`).
 */
export const SYNTHETIC_FIT_START = new Date('2030-01-01T06:00:00.000Z');
export const SYNTHETIC_FIT_SPEED_MPS = 4;

export const syntheticAt = (s: number) => new Date(SYNTHETIC_FIT_START.getTime() + s * 1000);

function mesgNum(name: string): number {
  const n = Profile.MesgNum[name];
  if (n === undefined) throw new Error(`fitsdk không có message ${name}`);
  return n;
}

export interface SyntheticFitOptions {
  readonly sport?: string;
  readonly seconds?: number;
  readonly laps?: readonly Record<string, unknown>[];
  readonly events?: readonly Record<string, unknown>[];
  readonly session?: boolean;
  /** Sửa trường của record giây thứ `s`; giá trị `undefined` thì bỏ trường. */
  readonly record?: (s: number) => Record<string, unknown>;
  /** Sửa trường của session; giá trị `undefined` thì bỏ trường. */
  readonly sessionFields?: Record<string, unknown>;
  /** Message thêm vào cuối file, ví dụ session môn khác. */
  readonly extra?: readonly { readonly name: string; readonly fields: Record<string, unknown> }[];
}

function defined(fields: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined));
}

export function encodeSyntheticRun({
  sport = 'running',
  seconds = 600,
  laps = [],
  events = [],
  session = true,
  record = () => ({}),
  sessionFields = {},
  extra = [],
}: SyntheticFitOptions = {}): Uint8Array {
  const encoder = new Encoder();
  // Kiểu `Mesg` của fitsdk không liệt kê trường; ghi trường theo tên trong profile FIT.
  const put = (name: string, fields: Record<string, unknown>) => {
    encoder.onMesg(mesgNum(name), fields);
  };
  const start = SYNTHETIC_FIT_START;
  const distance = (s: number) => s * SYNTHETIC_FIT_SPEED_MPS;

  put('FILE_ID', {
    type: 'activity',
    manufacturer: 'garmin',
    product: 1,
    serialNumber: 3_456_789_012,
    timeCreated: start,
  });
  put('USER_PROFILE', { friendlyName: 'Penn', age: 30, weight: 60, gender: 'male' });
  put('DEVICE_INFO', { timestamp: start, serialNumber: 3_456_789_012 });
  put('EVENT', { timestamp: start, event: 'timer', eventType: 'start' });
  for (const e of events) put('EVENT', e);
  for (let s = 0; s <= seconds; s++) {
    put(
      'RECORD',
      defined({
        timestamp: syntheticAt(s),
        distance: distance(s),
        heartRate: 150,
        cadence: 86,
        fractionalCadence: 0.5,
        positionLat: 123_456_789,
        positionLong: 987_654_321,
        ...record(s),
      }),
    );
  }
  for (const l of laps) put('LAP', l);
  if (session) {
    put(
      'SESSION',
      defined({
        timestamp: syntheticAt(seconds),
        startTime: start,
        sport,
        totalTimerTime: seconds,
        totalElapsedTime: seconds,
        totalDistance: distance(seconds),
        avgHeartRate: 150,
        maxHeartRate: 162,
        avgCadence: 86,
        avgFractionalCadence: 0.5,
        startPositionLat: 123_456_789,
        startPositionLong: 987_654_321,
        ...sessionFields,
      }),
    );
  }
  for (const m of extra) put(m.name, m.fields);
  return encoder.close();
}
