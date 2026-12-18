import type { ActivityMetricsV1 } from '@run-planner/contracts';

/**
 * Kiểm chứng nhận xét AI (spec §11.4). Hàm thuần: AI chỉ viết câu, mọi con số phải khớp chỉ số
 * code đã tính. Câu không qua bị loại kèm lý do, không bao giờ hiện như sự thật.
 */

export type ClaimKind = 'quan_sat' | 'goi_y' | 'du_doan';

export interface ClaimEvidence {
  readonly metric_id: string;
  readonly value: number;
}

export interface Claim {
  readonly text: string;
  readonly evidence: readonly ClaimEvidence[];
  readonly kind: ClaimKind;
}

/** Một chỉ số đã tính, cùng bước hiển thị: sai số cho phép là ±1 bước (spec §11.4 bước 2). */
export interface CatalogMetric {
  readonly value: number;
  readonly step: number;
  /** Cách viết số trong câu: thập phân thường hoặc phút:giây (pace, thời gian). */
  readonly format: 'decimal' | 'mm:ss';
}

export type MetricCatalog = ReadonlyMap<string, CatalogMetric>;

export type RejectReason =
  'no_evidence' | 'unknown_metric' | 'value_mismatch' | 'number_without_evidence' | 'prediction';

export interface ClaimVerdict extends Claim {
  readonly shown: boolean;
  readonly reasons: readonly RejectReason[];
}

const EPSILON = 1e-9;

/**
 * Các con số trong câu. Hiểu `4:43` (phút:giây → giây), `10,5` (thập phân kiểu Việt), `1.200`
 * (phân tách nghìn) và `10.5`. Số có chữ đứng ngay trước ("Z2", "V09") là mã, không tính; số viết liền
 * đơn vị ("15km", "150bpm") vẫn tính. Dấu âm bị bỏ: câu tả chiều bằng chữ ("thấp hơn 3 bpm").
 */
export function numbersInText(text: string): number[] {
  const found: number[] = [];
  const pattern =
    /(?<![\p{L}\d.,:])(\d+:\d{2}(?::\d{2})?|\d{1,3}(?:\.\d{3})+(?!\d)|\d+(?:[.,]\d+)?)(?![\d])/gu;
  for (const match of text.matchAll(pattern)) {
    const token = match[1] ?? '';
    if (token.includes(':')) {
      const parts = token.split(':').map(Number);
      found.push(parts.reduce((total, part) => total * 60 + part, 0));
    } else if (/^\d{1,3}(?:\.\d{3})+$/u.test(token)) {
      found.push(Number(token.replaceAll('.', '')));
    } else {
      found.push(Number(token.replace(',', '.')));
    }
  }
  return found;
}

function close(a: number, b: number, step: number): boolean {
  return Math.abs(a - b) <= step + EPSILON;
}

/** Kiểm một nhận định theo các bước 1-4 của spec §11.4 (bước 5 xem Ghi chú T23). */
export function verifyClaim(claim: Claim, catalog: MetricCatalog): ClaimVerdict {
  const reasons = new Set<RejectReason>();
  if (claim.kind === 'du_doan') reasons.add('prediction');
  if (claim.evidence.length === 0) reasons.add('no_evidence');

  const matched: CatalogMetric[] = [];
  for (const item of claim.evidence) {
    const metric = catalog.get(item.metric_id);
    if (!metric) {
      reasons.add('unknown_metric');
      continue;
    }
    if (!Number.isFinite(item.value) || !close(item.value, metric.value, metric.step))
      reasons.add('value_mismatch');
    else matched.push(metric);
  }

  // Mỗi số trong câu phải khớp một dẫn chứng đã đúng (cùng sai số ±1 bước hiển thị).
  for (const number of numbersInText(claim.text)) {
    // Câu viết độ lớn ("thấp hơn 3"), dẫn chứng có dấu (-3): so cả với trị tuyệt đối.
    const fits = (metric: CatalogMetric) =>
      close(number, metric.value, metric.step) ||
      close(number, Math.abs(metric.value), metric.step);
    if (!matched.some(fits)) reasons.add('number_without_evidence');
  }

  return { ...claim, shown: reasons.size === 0, reasons: [...reasons] };
}

export function verifyClaims(claims: readonly Claim[], catalog: MetricCatalog): ClaimVerdict[] {
  return claims.map((claim) => verifyClaim(claim, catalog));
}

export interface ReviewFacts {
  readonly distanceM: number;
  readonly durationS: number;
  readonly avgHr: number | null;
  readonly maxHr: number | null;
  readonly rpe: number | null;
  readonly metrics: ActivityMetricsV1 | null;
}

/**
 * Bộ chỉ số AI được dẫn chứng, kèm bước hiển thị của app. Chỉ chứa số code đã tính (spec §11.2):
 * chỉ số chưa đủ dữ liệu thì không có trong bộ, nên AI không dẫn được.
 */
export function reviewCatalog(facts: ReviewFacts): Map<string, CatalogMetric> {
  const catalog = new Map<string, CatalogMetric>();
  const add = (
    id: string,
    value: number | null | undefined,
    step: number,
    format: CatalogMetric['format'] = 'decimal',
  ) => {
    if (value === null || value === undefined || !Number.isFinite(value)) return;
    catalog.set(id, { value: Math.round(value / step) * step, step, format });
  };
  add('distance_km', facts.distanceM / 1000, 0.1);
  add('duration_min', facts.durationS / 60, 1);
  if (facts.distanceM > 0)
    add('avg_pace_s_per_km', facts.durationS / (facts.distanceM / 1000), 1, 'mm:ss');
  add('avg_hr', facts.avgHr, 1);
  add('max_hr', facts.maxHr, 1);
  add('rpe', facts.rpe, 1);

  const m = facts.metrics;
  if (!m) return catalog;
  if (m.sessionRpe.status === 'ok') add('session_rpe', m.sessionRpe.value, 1);
  if (m.drift.status === 'ok') add('hr_drift_pct', m.drift.value, 0.1);
  if (m.hrTime.status === 'ok')
    for (const [zone, seconds] of Object.entries(m.hrTime.value.zonesS))
      add(`hr_zone_${zone.toLowerCase()}_min`, seconds / 60, 1);
  if (m.comparison.status === 'ok') {
    add('baseline_mean_hr', m.comparison.value.meanHr, 1);
    add('baseline_delta_hr', m.comparison.value.deltaHr, 1);
  }
  m.kmSplits.forEach((split, index) => {
    if (split.distanceM > 0)
      add(`km_${index + 1}_pace_s`, split.durationS / (split.distanceM / 1000), 1, 'mm:ss');
  });
  return catalog;
}
