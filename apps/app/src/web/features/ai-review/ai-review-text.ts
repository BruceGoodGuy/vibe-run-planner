import type { AiReviewClaim } from '@run-planner/contracts';
import { formatNumberVi } from '@run-planner/ui';

type Reason = AiReviewClaim['reasons'][number];

/** Lý do loại câu, viết cho người chạy (spec §11.4). */
export const REJECT_REASONS: Record<Reason, string> = {
  prediction: 'là dự đoán; app không hiện dự đoán của AI',
  no_evidence: 'không dẫn tới số liệu nào',
  unknown_metric: 'dẫn tới số liệu app không có',
  value_mismatch: 'số dẫn chứng không khớp số app đã tính',
  number_without_evidence: 'có con số không khớp số liệu nào',
};

export function rejectText(reasons: readonly Reason[]): string {
  const order: Reason[] = [
    'prediction',
    'no_evidence',
    'unknown_metric',
    'value_mismatch',
    'number_without_evidence',
  ];
  const first = order.find((reason) => reasons.includes(reason));
  return first ? `Câu này ${REJECT_REASONS[first]}.` : 'Câu này không qua kiểm chứng.';
}

const LABELS: Record<string, string> = {
  distance_km: 'quãng đường',
  duration_min: 'thời gian',
  avg_pace_s_per_km: 'pace TB',
  avg_hr: 'nhịp tim TB',
  max_hr: 'nhịp tim tối đa',
  rpe: 'RPE',
  session_rpe: 'tải buổi',
  hr_drift_pct: 'trôi nhịp tim',
  baseline_mean_hr: 'nhịp tim TB cùng pace',
  baseline_delta_hr: 'chênh nhịp tim',
};
const UNITS: Record<string, string> = {
  distance_km: ' km',
  duration_min: ' phút',
  avg_pace_s_per_km: '/km',
  avg_hr: ' bpm',
  max_hr: ' bpm',
  hr_drift_pct: '%',
  baseline_mean_hr: ' bpm',
  baseline_delta_hr: ' bpm',
};

function paceText(seconds: number): string {
  const total = Math.round(seconds);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/** Chip dẫn chứng: "nhịp tim TB: 148 bpm", "km 3: 4:43/km". */
export function evidenceText(metricId: string, value: number): string {
  const km = /^km_(\d+)_pace_s$/u.exec(metricId);
  if (km) return `km ${km[1] ?? ''}: ${paceText(value)}/km`;
  const zone = /^hr_zone_([a-z0-9]+)_min$/u.exec(metricId);
  if (zone) return `vùng ${zone[1]?.toUpperCase() ?? ''}: ${formatNumberVi(value, 0)} phút`;
  const number = metricId === 'avg_pace_s_per_km' ? paceText(value) : formatNumberVi(value, 1);
  return `${LABELS[metricId] ?? metricId}: ${number}${UNITS[metricId] ?? ''}`;
}
