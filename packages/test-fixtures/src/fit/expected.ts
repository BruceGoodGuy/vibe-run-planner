/**
 * Số Strava hiển thị cho hai file FIT mẫu (T10). Nguồn: ảnh chụp bảng Laps trên Strava của Penn,
 * 2026-12-11 (cùng buổi chạy, Garmin đồng bộ sang). File mẫu là file gốc đã ẩn danh
 * (`pnpm fit:anonymize`), số đo giữ nguyên.
 *
 * Cách Strava làm tròn (so với file, T10):
 * - quãng đường: cắt bỏ, không làm tròn (296,48 m → 0,29 km);
 * - thời gian: làm tròn tới giây;
 * - pace: tính từ thời gian đã làm tròn tới giây (2:17 trên 0,5 km → 4:34/km), làm tròn tới giây;
 * - HR trung bình: có lap lệch 1 bpm so với số trung bình ghi trong lap.
 */
export interface DisplayedLap {
  /** Quãng đường hiển thị, km, 2 chữ số. */
  readonly km: number;
  /** Thời gian hiển thị, giây. */
  readonly timeS: number;
  /** Pace hiển thị, giây/km. */
  readonly paceS: number;
  readonly hr: number;
}

const lap = (km: number, time: string, pace: string, hr: number): DisplayedLap => ({
  km,
  timeS: seconds(time),
  paceS: seconds(pace),
  hr,
});

function seconds(text: string): number {
  if (text.endsWith('s')) return Number(text.slice(0, -1));
  const [m, s] = text.split(':').map(Number);
  return (m ?? 0) * 60 + (s ?? 0);
}

/** Bài 10 bước × 1 km (`fit/km-steps.fit`). */
export const KM_STEPS_STRAVA_LAPS: readonly DisplayedLap[] = [
  lap(1.0, '5:50', '5:50', 157),
  lap(1.0, '5:49', '5:49', 165),
  lap(1.0, '4:55', '4:55', 171),
  lap(1.0, '4:37', '4:37', 177),
  lap(1.0, '4:35', '4:35', 180),
  lap(1.0, '5:23', '5:23', 178),
  lap(1.0, '4:54', '4:54', 175),
  lap(1.0, '5:03', '5:03', 177),
  lap(1.0, '4:58', '4:58', 176),
  lap(1.0, '4:42', '4:42', 180),
  lap(0.29, '1:09', '3:57', 185),
];

/** Bài interval: khởi động, 9 bước bài, thả lỏng (`fit/interval.fit`). */
export const INTERVAL_STRAVA_LAPS: readonly DisplayedLap[] = [
  lap(1.0, '6:36', '6:36', 132),
  lap(1.0, '6:38', '6:38', 140),
  lap(1.0, '6:43', '6:43', 142),
  lap(0.0, '3s', '7:30', 145),
  lap(1.0, '4:22', '4:22', 167),
  lap(0.29, '2:00', '6:45', 162),
  lap(1.0, '4:29', '4:29', 170),
  lap(0.5, '2:17', '4:34', 174),
  lap(0.45, '3:00', '6:36', 161),
  lap(1.0, '4:36', '4:36', 171),
  lap(1.0, '4:35', '4:35', 175),
  lap(0.59, '4:00', '6:45', 162),
  lap(1.0, '4:24', '4:24', 174),
  lap(0.5, '2:13', '4:26', 178),
  lap(0.41, '3:00', '7:11', 163),
  lap(1.0, '4:19', '4:19', 175),
  lap(1.0, '6:31', '6:31', 163),
  lap(0.52, '3:29', '6:37', 160),
  lap(0.0, '2s', '5:37', 159),
];
