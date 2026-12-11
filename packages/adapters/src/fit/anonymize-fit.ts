import { Decoder, Encoder, Profile, Stream, type Mesg } from '@garmin/fitsdk';

/**
 * Ẩn danh file FIT thật trước khi đưa vào `packages/test-fixtures` (T10, repo public).
 * Công cụ chạy trên máy Penn, không phải code chạy thật (luật `adapters-testing-only-in-tests`).
 *
 * Danh sách cho phép (không phải danh sách chặn): chỉ giữ các message và trường cần để tính lap,
 * km, rep. Mọi thứ khác bị bỏ: vị trí, độ cao, thiết bị, hồ sơ người dùng, HRV, SpO2, stress,
 * nhiệt độ, nhịp thở, calo, training effect, tên bài, developer field...
 * Mọi mốc thời gian được dịch để buổi chạy bắt đầu đúng `startAt` (ngày giả).
 *
 * Tên trường là dạng thô (không mở subfield/component), khớp với cách `decodeFit` đọc.
 * File này chỉ import fitsdk để `node` chạy thẳng được từ CLI.
 */
const COMMON = ['timestamp', 'messageIndex', 'event', 'eventType'];
const TOTALS = [
  'startTime',
  'totalElapsedTime',
  'totalTimerTime',
  'totalDistance',
  'avgHeartRate',
  'maxHeartRate',
  'avgCadence',
  'avgFractionalCadence',
];
const ALLOWED: Readonly<Record<string, ReadonlySet<string>>> = {
  FILE_ID: new Set(['type', 'timeCreated']),
  EVENT: new Set(COMMON),
  RECORD: new Set(['timestamp', 'distance', 'heartRate', 'cadence', 'fractionalCadence']),
  LAP: new Set([...COMMON, ...TOTALS, 'intensity', 'wktStepIndex', 'lapTrigger', 'sport']),
  SESSION: new Set([...COMMON, ...TOTALS, 'sport', 'subSport', 'firstLapIndex', 'numLaps']),
  ACTIVITY: new Set([...COMMON, 'totalTimerTime', 'numSessions', 'type']),
  // Loại bước bài (để nhận rep); bỏ tên, ghi chú và mục tiêu pace.
  WORKOUT_STEP: new Set(['messageIndex', 'intensity', 'durationType', 'durationValue']),
};

export interface AnonymizeResult {
  readonly bytes: Uint8Array;
  /** Số message theo loại đã giữ, để Penn soát. */
  readonly kept: Readonly<Record<string, number>>;
  /** Các trường còn lại trong file ra, theo message, để Penn soát. */
  readonly keptFields: Readonly<Record<string, readonly string[]>>;
}

export function anonymizeFit(input: Uint8Array, startAt: Date): AnonymizeResult {
  const decoder = new Decoder(Stream.fromByteArray(input));
  if (!decoder.checkIntegrity()) throw new Error('File FIT hỏng hoặc không phải FIT');

  const names = new Map<number, string>();
  for (const [name, num] of Object.entries(Profile.MesgNum)) names.set(num, name);

  const ordered: { name: string; num: number; mesg: Record<string, unknown> }[] = [];
  const { errors } = decoder.read({
    // Giữ dạng thô để mã hoá lại đúng như gốc.
    expandSubFields: false,
    expandComponents: false,
    mergeHeartRates: false,
    includeUnknownData: false,
    mesgListener: (num: number, mesg: Mesg) => {
      const name = names.get(num);
      // `Mesg` của fitsdk không liệt kê trường; đọc trường theo tên trong profile FIT.
      if (name !== undefined && name in ALLOWED) ordered.push({ name, num, mesg: { ...mesg } });
    },
  });
  if (errors.length > 0) throw new Error('Không giải mã được file FIT');

  const session = ordered.find((m) => m.name === 'SESSION')?.mesg;
  const originalStart = session?.['startTime'];
  if (!(originalStart instanceof Date)) throw new Error('File FIT không có session');
  const shiftMs = startAt.getTime() - originalStart.getTime();

  const encoder = new Encoder();
  const kept: Record<string, number> = {};
  const keptFields: Record<string, Set<string>> = {};
  for (const { name, num, mesg } of ordered) {
    const allowed = ALLOWED[name] ?? new Set<string>();
    const fields = (keptFields[name] ??= new Set<string>());
    const clean: Record<string, unknown> = {};
    for (const [field, value] of Object.entries(mesg)) {
      if (!allowed.has(field) || value === undefined || value === null) continue;
      if (typeof value === 'object' && !(value instanceof Date)) continue;
      clean[field] = value instanceof Date ? new Date(value.getTime() + shiftMs) : value;
      fields.add(field);
    }
    encoder.onMesg(num, clean);
    kept[name] = (kept[name] ?? 0) + 1;
  }
  return {
    bytes: encoder.close(),
    kept,
    keptFields: Object.fromEntries(
      Object.entries(keptFields).map(([name, set]) => [name, [...set].sort()]),
    ),
  };
}
