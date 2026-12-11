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

export const LAP_KINDS = ['warmup', 'rep', 'recovery', 'cooldown', 'other'] as const;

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
  /** Chỉ số (`index`) của các lap là rep. */
  reps: z.array(z.number().int().nonnegative()).max(FIT_MAX_MESSAGES),
});

export type LapKind = (typeof LAP_KINDS)[number];
export type LapDetail = z.infer<typeof LapDetailSchema>;
export type KmSplit = z.infer<typeof KmSplitSchema>;
export type ActivityDetail = z.infer<typeof ActivityDetailSchema>;
