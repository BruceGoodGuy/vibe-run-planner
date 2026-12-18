import { z } from 'zod';

/**
 * File FIT sau khi giải mã (T10, spec §11.2). Adapter chỉ đổi tên trường và đơn vị, không tính gì:
 * mét, giây, bpm, bước/phút. Không có trường vị trí: adapter bỏ GPS ngay lúc giải mã (SECURITY §1).
 */

/**
 * Trần số message của một file FIT. Quy tắc app (Penn duyệt 2026-12-11): 24 giờ × 1 record/giây
 * = 86 400 record, cộng các message khác, nhân khoảng 2 để dư.
 */
export const FIT_MAX_MESSAGES = 200_000;

const isoTimestamp = z.iso.datetime({ precision: 3 });
const seconds = z.number().finite().nonnegative();
const meters = z.number().finite().nonnegative();
const heartRate = z.number().int().positive().max(255).nullable();
// Bước/phút (cả hai chân) = 2 × (cadence + fractional_cadence) của FIT, vốn tính theo một chân.
const cadenceSpm = z.number().finite().nonnegative().max(510).nullable();

export const FIT_LAP_INTENSITIES = [
  'active',
  'rest',
  'warmup',
  'cooldown',
  'recovery',
  'interval',
  'other',
] as const;

export const FitLapSchema = z.object({
  startAt: isoTimestamp,
  timerS: seconds,
  elapsedS: seconds,
  distanceM: meters,
  avgHr: heartRate,
  maxHr: heartRate,
  avgCadenceSpm: cadenceSpm,
  intensity: z.enum(FIT_LAP_INTENSITIES).nullable(),
  /** Có khi lap thuộc một bước của bài workout chạy trên đồng hồ. */
  wktStepIndex: z.number().int().nonnegative().nullable(),
});

export const FitRecordSchema = z.object({
  /** Giây kể từ `session.startAt`, theo đồng hồ thật (có cả lúc pause). */
  t: seconds,
  distanceM: meters.nullable(),
  hr: heartRate,
  cadenceSpm,
});

/** Toạ độ một record (T67), độ thập phân. Chỉ đi kèm `decodeFitWithRoute`, không nằm trong `FitActivity`. */
export const FitPositionSchema = z.object({
  /** Giây kể từ `session.startAt`, như `FitRecord.t`. */
  t: seconds,
  distanceM: meters,
  lat: z.number().finite().min(-90).max(90),
  lon: z.number().finite().min(-180).max(180),
});
export type FitPosition = z.infer<typeof FitPositionSchema>;

/** Trần số điểm của một đường chạy đã rút gọn (T67). */
export const ROUTE_MAX_POINTS = 300;

/**
 * Đường chạy đã cắt 200 m đầu và cuối, rút còn tối đa 300 điểm (T67). Mỗi điểm là
 * `[vĩ độ, kinh độ, mét từ lúc xuất phát, giây từ lúc xuất phát]`, toạ độ làm tròn 5 chữ số.
 */
export const ActivityRouteSchema = z.object({
  points: z
    .array(
      z.tuple([
        z.number().finite().min(-90).max(90),
        z.number().finite().min(-180).max(180),
        meters,
        seconds,
      ]),
    )
    .min(2)
    .max(ROUTE_MAX_POINTS),
});
export type ActivityRoute = z.infer<typeof ActivityRouteSchema>;

export const FitTimerEventSchema = z.object({
  t: seconds,
  type: z.enum(['start', 'stop']),
});

export const FitActivitySchema = z.object({
  session: z.object({
    startAt: isoTimestamp,
    timerS: seconds,
    elapsedS: seconds,
    distanceM: meters,
    avgHr: heartRate,
    maxHr: heartRate,
    avgCadenceSpm: cadenceSpm,
  }),
  laps: z.array(FitLapSchema).max(FIT_MAX_MESSAGES),
  records: z.array(FitRecordSchema).max(FIT_MAX_MESSAGES),
  timerEvents: z.array(FitTimerEventSchema).max(FIT_MAX_MESSAGES),
});

export type FitLapIntensity = (typeof FIT_LAP_INTENSITIES)[number];
export type FitLap = z.infer<typeof FitLapSchema>;
export type FitRecord = z.infer<typeof FitRecordSchema>;
export type FitTimerEvent = z.infer<typeof FitTimerEventSchema>;
export type FitActivity = z.infer<typeof FitActivitySchema>;

/** Lỗi đọc FIT. Chỉ ghi mã vào log, không ghi nội dung file (ARCHITECTURE §6). */
export type FitDecodeError =
  | 'fit_too_large'
  | 'fit_invalid_header'
  | 'fit_truncated'
  | 'fit_crc_mismatch'
  | 'fit_too_many_messages'
  | 'fit_no_session'
  | 'fit_not_running'
  | 'fit_decode_failed';

/**
 * Kết quả chuẩn hoá (domain `buildActivityDetail`). Pace là giây/km, `null` khi quãng đường 0.
 * Định dạng `4:43/km` là việc của giao diện.
 */
const paceSPerKm = z.number().finite().positive().nullable();

/**
 * Loại lap theo `intensity` của FIT. `active` gồm cả rep lẫn bước chạy hồi nếu bài trên đồng hồ không
 * đặt loại Recovery cho bước đó: file không phân biệt được, nên T10 không gắn nhãn rep. Nhận rep là
 * việc của bước so với kế hoạch (T21; Penn duyệt 2026-12-11).
 */
export const LAP_KINDS = ['warmup', 'active', 'recovery', 'cooldown', 'other'] as const;

export const LapDetailSchema = z.object({
  index: z.number().int().nonnegative(),
  kind: z.enum(LAP_KINDS),
  distanceM: meters,
  durationS: seconds,
  paceSPerKm,
  avgHr: heartRate,
  maxHr: heartRate,
  avgCadenceSpm: cadenceSpm,
});

export const KmSplitSchema = z.object({
  /** Km thứ mấy, đếm từ 1. */
  km: z.number().int().positive(),
  distanceM: meters,
  durationS: seconds,
  paceSPerKm,
  /** Trung bình theo thời gian của các mẫu trong km; `null` khi không có mẫu nào. */
  avgHr: z.number().finite().positive().nullable(),
  avgCadenceSpm: z.number().finite().nonnegative().nullable(),
  /** Đoạn lẻ cuối buổi, ngắn hơn 1 km. */
  partial: z.boolean(),
});

/**
 * Một bước của bài workout chạy trên đồng hồ: gộp các lap liền nhau cùng `wktStepIndex`
 * (auto-lap 1 km cắt một bước 1,5 km thành 2 lap). Số tổng hợp từ lap: HR và cadence trung bình theo
 * thời gian lap.
 */
export const WorkoutStepDetailSchema = z.object({
  stepIndex: z.number().int().nonnegative(),
  kind: z.enum(LAP_KINDS),
  /** Chỉ số (`index`) các lap thuộc bước, liền nhau. */
  lapIndices: z.array(z.number().int().nonnegative()).min(1).max(FIT_MAX_MESSAGES),
  distanceM: meters,
  durationS: seconds,
  paceSPerKm,
  avgHr: z.number().finite().positive().nullable(),
  maxHr: heartRate,
  avgCadenceSpm: z.number().finite().nonnegative().nullable(),
});

export const ActivityDetailSchema = z.object({
  summary: z.object({
    startAt: isoTimestamp,
    distanceM: meters,
    timerS: seconds,
    elapsedS: seconds,
    paceSPerKm,
    avgHr: heartRate,
    maxHr: heartRate,
    avgCadenceSpm: cadenceSpm,
  }),
  laps: z.array(LapDetailSchema).max(FIT_MAX_MESSAGES),
  kmSplits: z.array(KmSplitSchema).max(FIT_MAX_MESSAGES),
  steps: z.array(WorkoutStepDetailSchema).max(FIT_MAX_MESSAGES),
});

export type LapKind = (typeof LAP_KINDS)[number];
export type LapDetail = z.infer<typeof LapDetailSchema>;
export type WorkoutStepDetail = z.infer<typeof WorkoutStepDetailSchema>;
export type KmSplit = z.infer<typeof KmSplitSchema>;
export type ActivityDetail = z.infer<typeof ActivityDetailSchema>;
