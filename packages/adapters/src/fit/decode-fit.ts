import { Decoder, Stream, type EventMesg, type LapMesg, type SessionMesg } from '@garmin/fitsdk';
import {
  err,
  FitActivitySchema,
  ok,
  type FitActivity,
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
 * - Giải mã là code đồng bộ nên không ngắt bằng đồng hồ được; thay "timeout" bằng trần số message.
 * - Không giữ GPS, thiết bị hay hồ sơ người dùng: chỉ lấy các trường liệt kê dưới đây.
 *
 * Licence FIT cấm phân phối lại SDK: adapter này chỉ chạy phía Worker, không vào bundle web.
 */
export const FIT_LIMITS = {
  /** Task T10, SECURITY §1, cùng trần với `readFit` (T09). */
  maxBytes: 10 * 1024 * 1024,
  /**
   * Quy tắc app (Penn duyệt 2026-12-11): 24 giờ × 1 record/giây = 86 400 record, cộng các message
   * khác, nhân khoảng 2 để dư.
   */
  maxMessages: 200_000,
} as const;

const HEADER_MIN_BYTES = 12;
const CRC_BYTES = 2;

class MessageBudgetExceeded extends Error {}

export function fitsdkDecoder() {
  return {
    decode(bytes: Uint8Array): Result<FitActivity, FitDecodeError> {
      return decodeFit(bytes);
    },
  };
}

export function decodeFit(bytes: Uint8Array): Result<FitActivity, FitDecodeError> {
  if (bytes.byteLength > FIT_LIMITS.maxBytes) return err('fit_too_large');
  try {
    const decoder = new Decoder(Stream.fromByteArray(bytes));
    if (!decoder.isFIT()) return err('fit_invalid_header');
    if (isTruncated(bytes)) return err('fit_truncated');
    if (!decoder.checkIntegrity()) return err('fit_crc_mismatch');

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

type Messages = ReturnType<Decoder['read']>['messages'];

function toActivity(messages: Messages): Result<FitActivity, FitDecodeError> {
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
  return parsed.success ? ok(parsed.data) : err('fit_decode_failed');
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
