import { Decoder, Stream, type EventMesg, type LapMesg, type SessionMesg } from '@garmin/fitsdk';
import {
  err,
  FitActivitySchema,
  FitPositionSchema,
  FIT_MAX_MESSAGES,
  ok,
  type FitActivity,
  type FitPosition,
  type FitDecodeError,
  type FitLapIntensity,
  type Result,
} from '@run-planner/contracts';

/**
 * Giải mã file FIT bằng `@garmin/fitsdk` (T10). Chỉ đổi tên trường và đơn vị; nghiệp vụ ở domain.
 *
 * Bảo mật (SECURITY §1): file do nguồn ngoài gửi, coi là không tin cậy.
 * - Trần 10 MiB, kiểm lại dù bộ đọc stream (T09) đã kiểm.
 * - Kiểm header và CRC trước khi giải mã; mọi lỗi của thư viện trả về `Result`, không throw.
 * - Giải mã là code đồng bộ nên không ngắt bằng đồng hồ được; thay "timeout" bằng trần số message,
 *   đếm bằng cách duyệt cấu trúc file trước khi giải mã.
 * - Tắt `mergeHeartRates` và phần mở rộng trường: chúng nhân bộ nhớ lên hàng trăm lần (PoC review T10).
 * - Không giữ GPS, thiết bị hay hồ sơ người dùng: chỉ lấy các trường liệt kê dưới đây.
 *
 * Licence FIT cấm phân phối lại SDK: adapter này chỉ chạy phía Worker, không vào bundle web.
 */
export const FIT_LIMITS = {
  /** Task T10, SECURITY §1, cùng trần với `readFit` (T09). */
  maxBytes: 10 * 1024 * 1024,
  /** Đếm cả định nghĩa và message lạ (`scanMessages`). */
  maxMessages: FIT_MAX_MESSAGES,
} as const;

const HEADER_MIN_BYTES = 12;
const CRC_BYTES = 2;

class MessageBudgetExceeded extends Error {}

export function fitsdkDecoder() {
  return {
    decode(bytes: Uint8Array): Result<FitActivity, FitDecodeError> {
      return decodeFit(bytes);
    },
    decodeWithRoute(bytes: Uint8Array) {
      return decodeFitWithRoute(bytes);
    },
  };
}

export function decodeFit(bytes: Uint8Array): Result<FitActivity, FitDecodeError> {
  const decoded = decodeFitWithRoute(bytes);
  return decoded.ok ? ok(decoded.value.activity) : err(decoded.error);
}

/**
 * Như `decodeFit`, thêm toạ độ từng record (độ thập phân) để dựng đường chạy (T67). Toạ độ chỉ dùng
 * ngay trong lượt đồng bộ: domain cắt 200 m đầu và cuối, rút gọn rồi mới lưu. Không ghi log.
 */
export function decodeFitWithRoute(
  bytes: Uint8Array,
): Result<{ activity: FitActivity; positions: FitPosition[] }, FitDecodeError> {
  if (bytes.byteLength > FIT_LIMITS.maxBytes) return err('fit_too_large');
  try {
    const decoder = new Decoder(Stream.fromByteArray(bytes));
    if (!decoder.isFIT()) return err('fit_invalid_header');
    if (isTruncated(bytes)) return err('fit_truncated');
    if (!decoder.checkIntegrity()) return err('fit_crc_mismatch');
    // Đếm trước bằng cấu trúc file, gồm cả message lạ mà fitsdk giải mã nhưng không báo qua listener.
    const scan = scanMessages(bytes, FIT_LIMITS.maxMessages);
    if (scan === 'too_many') return err('fit_too_many_messages');
    if (scan === 'malformed') return err('fit_decode_failed');

    let count = 0;
    const { messages, errors } = decoder.read({
      mesgListener: () => {
        count += 1;
        if (count > FIT_LIMITS.maxMessages) throw new MessageBudgetExceeded();
      },
      // Chỉ đọc trường gốc (distance, heart_rate, cadence, avg_cadence...). Tắt phần mở rộng
      // không dùng tới để bớt CPU và bộ nhớ (trần CPU gói Free, T10).
      expandSubFields: false,
      expandComponents: false,
      mergeHeartRates: false,
      includeUnknownData: false,
      decodeMemoGlobs: false,
    });
    if (errors.some((e) => e instanceof MessageBudgetExceeded)) {
      return err('fit_too_many_messages');
    }
    if (errors.length > 0) return err('fit_decode_failed');
    return toActivity(messages);
  } catch {
    return err('fit_decode_failed');
  }
}

/** Kích thước khai trong header lớn hơn số byte nhận được: file bị cắt cụt. */
function isTruncated(bytes: Uint8Array): boolean {
  if (bytes.byteLength < HEADER_MIN_BYTES) return true;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const headerSize = view.getUint8(0);
  const dataSize = view.getUint32(4, true);
  return bytes.byteLength < headerSize + dataSize + CRC_BYTES;
}

/**
 * Duyệt cấu trúc record của file FIT (header 1 byte, định nghĩa, dữ liệu; theo FIT protocol) mà không
 * giải mã trường, để đếm mọi message và định nghĩa. Chạy tuyến tính theo số byte, không cấp phát
 * theo nội dung. File nối nhiều FIT liền nhau cũng được đếm hết.
 */
function scanMessages(bytes: Uint8Array, limit: number): 'ok' | 'too_many' | 'malformed' {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let count = 0;
  let pos = 0;
  while (pos < bytes.byteLength) {
    if (pos + HEADER_MIN_BYTES > bytes.byteLength) return 'malformed';
    const headerSize = view.getUint8(pos);
    const end = pos + headerSize + view.getUint32(pos + 4, true);
    if (headerSize < HEADER_MIN_BYTES || end + CRC_BYTES > bytes.byteLength) return 'malformed';
    const sizes = new Map<number, number>();
    let p = pos + headerSize;
    while (p < end) {
      const header = view.getUint8(p);
      p += 1;
      if ((header & 0x80) !== 0) {
        // Header nén mốc thời gian: kiểu local ở bit 5–6.
        const size = sizes.get((header >> 5) & 0x03);
        if (size === undefined) return 'malformed';
        p += size;
      } else if ((header & 0x40) !== 0) {
        // Định nghĩa: 1 byte dự phòng, 1 byte kiến trúc, 2 byte số message, 1 byte số trường.
        if (p + 5 > end) return 'malformed';
        const fields = view.getUint8(p + 4);
        p += 5;
        let size = 0;
        for (let i = 0; i < fields; i++) {
          if (p + 3 > end) return 'malformed';
          size += view.getUint8(p + 1);
          p += 3;
        }
        if ((header & 0x20) !== 0) {
          if (p + 1 > end) return 'malformed';
          const devFields = view.getUint8(p);
          p += 1;
          for (let i = 0; i < devFields; i++) {
            if (p + 3 > end) return 'malformed';
            size += view.getUint8(p + 1);
            p += 3;
          }
        }
        sizes.set(header & 0x0f, size);
      } else {
        const size = sizes.get(header & 0x0f);
        if (size === undefined) return 'malformed';
        p += size;
      }
      count += 1;
      if (count > limit) return 'too_many';
    }
    if (p !== end) return 'malformed';
    pos = end + CRC_BYTES;
  }
  return 'ok';
}

type Messages = ReturnType<Decoder['read']>['messages'];

function toActivity(
  messages: Messages,
): Result<{ activity: FitActivity; positions: FitPosition[] }, FitDecodeError> {
  const sessions = (messages.sessionMesgs ?? []).filter((s) => s.startTime !== undefined);
  if (sessions.length === 0) return err('fit_no_session');
  // File nhiều môn: lấy session chạy bộ đầu tiên, chỉ giữ dữ liệu trong khung giờ của nó.
  const session = sessions.find((s) => s.sport === 'running');
  if (session === undefined) return err('fit_not_running');

  const startMs = toMs(session.startTime);
  if (startMs === null) return err('fit_no_session');
  // Thiếu tổng thời gian thì lấy mốc ghi session; không có cả hai thì không biết khung giờ.
  const declaredS = nonNegative(session.totalElapsedTime);
  const sessionEndMs = toMs(session.timestamp);
  const endMs =
    declaredS !== null ? startMs + declaredS * 1000 : sessionEndMs !== null ? sessionEndMs : null;
  if (endMs === null || endMs < startMs) return err('fit_decode_failed');
  const elapsedS = (endMs - startMs) / 1000;
  const within = (ms: number | null): ms is number => ms !== null && ms >= startMs && ms <= endMs;

  const laps = (messages.lapMesgs ?? []).flatMap((l) => {
    const ms = toMs(l.startTime);
    return within(ms) ? [toLap(l, ms)] : [];
  });

  const records = (messages.recordMesgs ?? []).flatMap((r) => {
    const ms = toMs(r.timestamp);
    if (!within(ms)) return [];
    return [
      {
        t: (ms - startMs) / 1000,
        distanceM: nonNegative(r.distance),
        hr: heartRate(r.heartRate),
        cadenceSpm: cadenceSpm(r.cadence, r.fractionalCadence),
      },
    ];
  });

  const positions = (messages.recordMesgs ?? []).flatMap((r) => {
    const lat = degrees(r.positionLat, 90);
    const lon = degrees(r.positionLong, 180);
    const distanceM = nonNegative(r.distance);
    const ms = toMs(r.timestamp);
    return within(ms) && lat !== null && lon !== null && distanceM !== null
      ? [{ t: (ms - startMs) / 1000, distanceM, lat, lon }]
      : [];
  });

  const timerEvents = (messages.eventMesgs ?? []).flatMap((e) => {
    const ms = toMs(e.timestamp);
    const type = timerEventType(e);
    return within(ms) && type !== null ? [{ t: (ms - startMs) / 1000, type }] : [];
  });

  const parsed = FitActivitySchema.safeParse({
    session: {
      startAt: new Date(startMs).toISOString(),
      timerS: nonNegative(session.totalTimerTime) ?? 0,
      elapsedS,
      distanceM: nonNegative(session.totalDistance) ?? 0,
      avgHr: heartRate(session.avgHeartRate),
      maxHr: heartRate(session.maxHeartRate),
      avgCadenceSpm: avgCadence(session),
    },
    laps,
    records,
    timerEvents,
  });
  const route = FitPositionSchema.array().max(FIT_MAX_MESSAGES).safeParse(positions);
  return parsed.success
    ? ok({ activity: parsed.data, positions: route.success ? route.data : [] })
    : err('fit_decode_failed');
}

/** FIT lưu vị trí bằng semicircle: độ = semicircle × 180 / 2^31. Ngoài khoảng hợp lệ thì bỏ. */
function degrees(semicircles: unknown, limit: number): number | null {
  if (typeof semicircles !== 'number' || !Number.isFinite(semicircles)) return null;
  const value = (semicircles * 180) / 2 ** 31;
  return Math.abs(value) <= limit ? value : null;
}

function toLap(l: LapMesg, startMs: number) {
  return {
    startAt: new Date(startMs).toISOString(),
    timerS: nonNegative(l.totalTimerTime) ?? 0,
    elapsedS: nonNegative(l.totalElapsedTime) ?? 0,
    distanceM: nonNegative(l.totalDistance) ?? 0,
    avgHr: heartRate(l.avgHeartRate),
    maxHr: heartRate(l.maxHeartRate),
    avgCadenceSpm: avgCadence(l),
    intensity: intensity(l.intensity),
    wktStepIndex: typeof l.wktStepIndex === 'number' ? l.wktStepIndex : null,
  };
}

const INTENSITIES: ReadonlySet<string> = new Set<FitLapIntensity>([
  'active',
  'rest',
  'warmup',
  'cooldown',
  'recovery',
  'interval',
  'other',
]);

function intensity(value: LapMesg['intensity']): FitLapIntensity | null {
  return typeof value === 'string' && INTENSITIES.has(value) ? value : null;
}

/** Chỉ sự kiện của đồng hồ bấm giờ: bắt đầu hoặc dừng (kể cả tự dừng). */
function timerEventType(e: EventMesg): 'start' | 'stop' | null {
  if (e.event !== 'timer') return null;
  if (e.eventType === 'start') return 'start';
  if (
    e.eventType === 'stop' ||
    e.eventType === 'stopAll' ||
    e.eventType === 'stopDisable' ||
    e.eventType === 'stopDisableAll'
  ) {
    return 'stop';
  }
  return null;
}

/** FIT ghi cadence chạy theo một chân (strides/min); Garmin Connect hiện bước/phút = × 2. */
function cadenceSpm(whole: unknown, fraction: unknown): number | null {
  const w = finite(whole);
  if (w === null || w < 0) return null;
  return 2 * (w + (finite(fraction) ?? 0));
}

/** `avg_running_cadence` chỉ là tên khác (subfield) của `avg_cadence` khi môn là chạy bộ. */
function avgCadence(m: SessionMesg | LapMesg): number | null {
  return cadenceSpm(m.avgCadence, m.avgFractionalCadence);
}

function heartRate(value: unknown): number | null {
  const v = finite(value);
  return v !== null && Number.isInteger(v) && v > 0 && v <= 255 ? v : null;
}

function nonNegative(value: unknown): number | null {
  const v = finite(value);
  return v !== null && v >= 0 ? v : null;
}

function finite(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function toMs(value: unknown): number | null {
  if (value instanceof Date) {
    const ms = value.getTime();
    return Number.isFinite(ms) ? ms : null;
  }
  return null;
}
