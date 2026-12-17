import type { CheckinActivity, PainLocation, ShoeWear } from '@run-planner/contracts';
import { formatNumberVi } from '@run-planner/ui';

export const CHECKIN_PATH = /^\/activities\/([^/]+)\/checkin$/;
export const checkinHref = (activityId: string) =>
  `/activities/${encodeURIComponent(activityId)}/checkin`;

/** Mô tả mức RPE theo màn mẫu MCheckin. */
const RPE_WORDS = [
  'Nghỉ',
  'Rất nhẹ',
  'Nhẹ',
  'Nhẹ',
  'Vừa',
  'Vừa',
  'Khá nặng',
  'Nặng',
  'Rất nặng',
  'Gần hết sức',
  'Hết sức',
] as const;

export function rpeText(rpe: number | null) {
  return rpe === null ? 'Chưa chọn' : `${rpe} · ${RPE_WORDS[rpe] ?? ''}`;
}

export const painLabels: Record<PainLocation, string> = {
  calf: 'Bắp chân',
  knee: 'Đầu gối',
  shin: 'Ống chân',
  achilles: 'Gân Achilles',
  foot: 'Bàn chân',
};

const km = (m: number) => `${formatNumberVi(m / 1000, 0)} km`;

export function shoeOption(shoe: ShoeWear) {
  return `${shoe.name} · ${km(shoe.totalM)}`;
}

export function shoeText(shoe: ShoeWear) {
  const limit = km(shoe.replaceAtM);
  return shoe.remainingM > 0
    ? `Còn ${km(shoe.remainingM)} tới mốc thay giày (${limit}).`
    : `Đã quá mốc thay giày (${limit}) ${km(-shoe.remainingM)}.`;
}

const vietnam = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh',
  weekday: 'short',
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

/** Ví dụ `Chạy sáng · T3 15/12 · 21:18 · 10 km`. */
export function activityContext(activity: CheckinActivity) {
  const parts = Object.fromEntries(
    vietnam.formatToParts(new Date(activity.startAt)).map(({ type, value }) => [type, value]),
  );
  // "Thứ 3"/"Th 3" → "T3", "Chủ Nhật" → "CN" (máy và trình duyệt khác nhau dùng dạng khác nhau).
  const raw = parts.weekday ?? '';
  const weekday = /chủ|cn/i.test(raw) ? 'CN' : `T${raw.replace(/\D/g, '')}`;
  const when = `${weekday} ${parts.day}/${parts.month} · ${parts.hour}:${parts.minute}`;
  const distance = `${formatNumberVi(activity.distanceM / 1000, 1)} km`;
  return [activity.name, when, distance].filter(Boolean).join(' · ');
}

export function shortDay(date: string) {
  return `${date.slice(8, 10)}/${date.slice(5, 7)}`;
}
