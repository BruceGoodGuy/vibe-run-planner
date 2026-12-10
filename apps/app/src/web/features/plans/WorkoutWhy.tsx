import { SourceTag, formatNumberVi } from '@run-planner/ui';
import { formatPlanDate, formatPlanKm, formatPlanPace, formatPlanTime } from './format';
import { ruleSourceText } from './rule-text';

const purposes = {
  aerobic_endurance: 'Sức bền hiếu khí',
  long_endurance: 'Sức bền cho chạy dài',
  recovery: 'Hồi phục',
  running_economy: 'Hiệu quả chạy',
  lactate_threshold: 'Ngưỡng lactate',
  vo2max: 'VO₂max',
  race_specific: 'Thích nghi với pace đua',
  benchmark_test: 'Test mốc thành tích',
};

const adjustments = {
  LEG_GYM: 'Tránh xếp bài nặng gần buổi gym chân',
  HEAVY_SPACING: 'Giữ khoảng cách giữa các bài nặng',
  LIMITED_VOLUME_OR_TIME: 'Giới hạn theo khối lượng hoặc thời gian rảnh',
  LONG_RUN_VOLUME_LIMIT: 'Giới hạn khối lượng chạy dài',
};

/** Các trường đọc từ trace §10. Màn chi tiết buổi của T26 sẽ truyền trace vào đây. */
export interface WorkoutWhyTrace {
  readonly purpose: keyof typeof purposes;
  readonly secondary_purpose?: 'race_specific';
  readonly unpaced_easy_limit?: { readonly maxDurationS: number; readonly evidence: 'app_rule' };
  readonly pace_source: {
    readonly benchmark: {
      readonly date: string;
      readonly distanceM: number;
      readonly timeS: number;
    };
    readonly vdot: number;
    readonly vdotSource: 'daniels-gilbert-1979';
    readonly ranges: readonly {
      readonly zone: string;
      readonly pace: { readonly fastS: number; readonly slowS: number };
      readonly source: 'vdot-o2-2026-12-07' | 'daniels-gilbert-1979';
      readonly evidence?: 'app_rule';
    }[];
  } | null;
  readonly hr_source: {
    readonly basis: 'lthr' | 'hrmax';
    readonly source: 'friel-lthr' | 'daniels-hrmax';
    readonly referenceBpm: number;
    readonly ranges: readonly {
      readonly zone: string;
      readonly hr: {
        readonly name: string;
        readonly pctMin: number | null;
        readonly pctMax: number | null;
        readonly minBpm: number | null;
        readonly maxBpm: number | null;
        readonly condition: 'WELL_TRAINED_ONLY' | null;
      };
      readonly evidence?: 'app_rule';
    }[];
  } | null;
  readonly volume_rule: {
    readonly weekDistanceM: number;
    readonly quality: readonly {
      readonly zone: string;
      readonly distanceM: number;
      readonly weekPercent: number;
      readonly maxPercent: number | null;
      readonly source: 'daniels-running-formula' | 'app-rule';
      readonly evidence: 'app_rule';
    }[];
  };
  readonly placement: {
    readonly previousHardHours: number | null;
    readonly nextHardHours: number | null;
    readonly previousLegGymHours: number | null;
    readonly nextLegGymHours: number | null;
  };
  readonly rules: readonly string[];
  readonly adjustments: readonly (keyof typeof adjustments)[];
}

const number = (value: number) => formatNumberVi(value, 20);
const percent = (value: number) => `${number(value)}%`;

function range(min: number | null, max: number | null, unit: string, openMax = false) {
  if (max === null) return min === null ? '—' : `≥ ${number(min)}${unit}`;
  if (min === null) return `${openMax ? '<' : '≤'} ${number(max)}${unit}`;
  if (openMax) return `≥ ${number(min)}${unit} và < ${number(max)}${unit}`;
  return `${number(min)}–${number(max)}${unit}`;
}

const placementLabels = {
  previousHardHours: 'Bài nặng trước',
  nextHardHours: 'Mốc nặng tiếp theo',
  previousLegGymHours: 'Gym chân trước',
  nextLegGymHours: 'Gym chân sau',
} satisfies Record<keyof WorkoutWhyTrace['placement'], string>;

export function WorkoutWhy({ trace }: { readonly trace: WorkoutWhyTrace }) {
  const { pace_source: pace, hr_source: hr, volume_rule: volume } = trace;
  return (
    <details className="rounded-[20px] border border-hairline bg-white px-4 shadow-card">
      <summary className="min-h-11 cursor-pointer py-3 text-sm font-bold text-cobalt">
        Vì sao có bài này và số lấy từ đâu
      </summary>
      <dl className="mb-4 space-y-1 text-sm tabular-nums">
        <dt className="font-bold">Mục đích</dt>
        <dd>
          {purposes[trace.purpose]}
          {trace.secondary_purpose && ` · ${purposes[trace.secondary_purpose]}`}
        </dd>
        {pace && (
          <>
            <dt className="pt-2 font-bold">Nguồn pace</dt>
            <dd>
              Mốc {formatPlanKm(pace.benchmark.distanceM)} trong{' '}
              {formatPlanTime(pace.benchmark.timeS)} ngày {formatPlanDate(pace.benchmark.date)}
              {' · '}VDOT {number(pace.vdot)} · {ruleSourceText[pace.vdotSource]}
            </dd>
            {pace.ranges.map(({ zone, pace: { fastS, slowS }, source, evidence }) => (
              <dd key={zone}>
                {zone} · {formatPlanPace(fastS)}
                {fastS !== slowS && `–${formatPlanPace(slowS)}`}
                {' · '}
                {source === 'vdot-o2-2026-12-07' ? 'VDOT O₂, 07/12/2026' : ruleSourceText[source]}
                {evidence && ' · Quy tắc app'}
              </dd>
            ))}
          </>
        )}
        {hr && (
          <>
            <dt className="pt-2 font-bold">Nguồn nhịp tim</dt>
            <dd>
              {hr.basis === 'hrmax' ? 'HRmax' : 'LTHR'} {number(hr.referenceBpm)} bpm ·{' '}
              {hr.source === 'friel-lthr'
                ? ruleSourceText['friel-2009']
                : ruleSourceText['daniels-running-formula']}
            </dd>
            {hr.ranges.map(({ zone, hr: band, evidence }) => (
              <dd key={zone}>
                {zone} ({band.name}) · {range(band.pctMin, band.pctMax, '%', hr.basis === 'lthr')}
                {' · '}
                {range(band.minBpm, band.maxBpm, ' bpm')}
                {band.condition === 'WELL_TRAINED_ONLY' && ' · Dành cho người đã tập tốt'}
                {evidence && ' · Quy tắc app'}
              </dd>
            ))}
          </>
        )}
        {trace.unpaced_easy_limit && (
          <>
            <dt className="pt-2 font-bold">Giới hạn chạy nhẹ khi chưa có pace</dt>
            <dd>{number(trace.unpaced_easy_limit.maxDurationS)} giây · Quy tắc app</dd>
          </>
        )}
        <dt className="pt-2 font-bold">Khối lượng tuần</dt>
        <dd>
          {formatPlanKm(volume.weekDistanceM)} · <SourceTag source="app" />
        </dd>
        {volume.quality.map(({ zone, distanceM, weekPercent, maxPercent, source }) => (
          <dd key={zone}>
            {zone} · {formatPlanKm(distanceM)} · {percent(weekPercent)} km tuần
            {maxPercent !== null && ` · Ngưỡng ≤ ${percent(maxPercent)}`}
            {' · '}
            {ruleSourceText[source]}
            {source !== 'app-rule' && ' · Quy tắc app'}
          </dd>
        ))}
        <dt className="pt-2 font-bold">Khoảng cách trong lịch</dt>
        {Object.entries(placementLabels).map(([key, label]) => {
          const hours = trace.placement[key as keyof typeof placementLabels];
          return (
            <dd key={key}>
              {label} · {hours === null ? 'Không có' : `${number(hours)} giờ`}
            </dd>
          );
        })}
        <dt className="pt-2 font-bold">Quy tắc đã áp dụng</dt>
        <dd>{trace.rules.join(' · ')}</dd>
        {trace.adjustments.length > 0 && (
          <>
            <dt className="pt-2 font-bold">Điều chỉnh</dt>
            <dd>{trace.adjustments.map((code) => adjustments[code]).join(' · ')}</dd>
          </>
        )}
      </dl>
    </details>
  );
}
