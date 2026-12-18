import type { Proposal } from '@run-planner/contracts';
import { formatNumberVi } from '@run-planner/ui';

const PAIN: Record<string, string> = {
  calf: 'bắp chân',
  knee: 'đầu gối',
  shin: 'ống chân',
  achilles: 'gân Achilles',
  foot: 'bàn chân',
};

export const dayText = (date: string) => {
  const [, month, day] = date.split('-');
  return `${day}/${month}`;
};

const minutes = (seconds: number | null) =>
  seconds === null ? '' : ` ${formatNumberVi(seconds / 60, 0)} phút`;

export function workoutText(w: NonNullable<Proposal['after']>): string {
  return `${w.title}${minutes(w.durationS)} · ${dayText(w.date)}`;
}

export function proposalTitle(p: Proposal): string {
  if (p.kind === 'unknown' || !p.after) return 'Đề xuất app chưa đọc được';
  return `Đổi bài nặng ngày ${dayText(p.after.date)} thành chạy nhẹ${minutes(p.after.durationS)}`;
}

export function proposalReason(p: Proposal): string {
  if (p.kind === 'hrv_skip_hard' && p.hrv)
    return `HRV trung bình 7 đêm ${formatNumberVi(p.hrv.mean7Ms, 0)} ms, dưới ngưỡng thấp ${formatNumberVi(p.hrv.lowMs, 0)} ms của chính bạn (60 ngày trước).`;
  if (p.kind !== 'pain_skip_hard') return '';
  const places = p.painLocations.map((place) => PAIN[place] ?? place).join(', ');
  return `Bạn báo đau ${places} 2 buổi liên tiếp. Đau kéo dài trên 3 ngày nên đi khám.`;
}

export const STATUS_TEXT: Record<Proposal['status'], string> = {
  pending: 'Chờ duyệt',
  accepted: 'Đã duyệt',
  applied: 'Đã duyệt',
  rejected: 'Đã từ chối',
};
