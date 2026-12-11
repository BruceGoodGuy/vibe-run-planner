import { Decoder, Encoder, Profile, Stream, type Mesg } from '@garmin/fitsdk';

/**
 * Ẩn danh file FIT thật trước khi đưa vào `packages/test-fixtures` (T10, repo public).
 * Công cụ chạy trên máy Penn, không phải code chạy thật (luật `adapters-testing-only-in-tests`).
 *
 * - Chỉ giữ message cần để tính lap, km, rep: file_id, event, record, lap, session, activity.
 *   Bỏ hồ sơ người dùng, thiết bị, vị trí, tên bài, HRV, developer field và mọi message khác.
 * - Trong message giữ lại, bỏ mọi trường vị trí, serial, tên và giờ địa phương.
 * - Dịch mọi mốc thời gian để buổi chạy bắt đầu đúng `startAt` (ngày giả).
 *
 * File này chỉ import fitsdk để `node` chạy thẳng được từ CLI.
 */
const KEEP = new Set(['FILE_ID', 'EVENT', 'RECORD', 'LAP', 'SESSION', 'ACTIVITY']);
// Độ cao theo thời gian cùng quãng đường có thể giúp dò lại tuyến chạy; lap/km/rep không cần.
const DROP_FIELD =
  /position|lat$|long$|serial|name|gps|local|manufacturer|product|altitude|ascent|descent|grade/i;

export interface AnonymizeResult {
  readonly bytes: Uint8Array;
  /** Số message theo loại đã giữ, để Penn soát. */
  readonly kept: Readonly<Record<string, number>>;
  readonly droppedFields: readonly string[];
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
      if (name !== undefined && KEEP.has(name)) ordered.push({ name, num, mesg: { ...mesg } });
    },
  });
  if (errors.length > 0) throw new Error('Không giải mã được file FIT');

  const session = ordered.find((m) => m.name === 'SESSION')?.mesg;
  const originalStart = session?.['startTime'];
  if (!(originalStart instanceof Date)) throw new Error('File FIT không có session');
  const shiftMs = startAt.getTime() - originalStart.getTime();

  const encoder = new Encoder();
  const kept: Record<string, number> = {};
  const dropped = new Set<string>();
  for (const { name, num, mesg } of ordered) {
    const clean: Record<string, unknown> = {};
    for (const [field, value] of Object.entries(mesg)) {
      if (field === 'developerFields' || DROP_FIELD.test(field)) {
        dropped.add(field);
        continue;
      }
      clean[field] = value instanceof Date ? new Date(value.getTime() + shiftMs) : value;
    }
    if (name === 'FILE_ID') clean['manufacturer'] = 'development';
    encoder.onMesg(num, clean);
    kept[name] = (kept[name] ?? 0) + 1;
  }
  return { bytes: encoder.close(), kept, droppedFields: [...dropped].sort() };
}
