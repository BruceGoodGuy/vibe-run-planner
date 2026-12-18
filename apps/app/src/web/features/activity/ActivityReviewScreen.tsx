import type { ActivityMetricsV1, ActivityReview } from '@run-planner/contracts';
import {
  Button,
  Card,
  HeroCard,
  InfoNote,
  Pill,
  SourceTag,
  Spinner,
  StickyHeader,
  formatNumberVi,
} from '@run-planner/ui';
import { useEffect, useState, type MouseEventHandler, type ReactNode } from 'react';
import { AiReviewCard } from '../ai-review';
import { KmTrends, RouteCard } from './ActivityVisuals';
import { fetchActivityReview } from './api';
import {
  activityHref,
  actualText,
  CRITERION_LABELS,
  durationText,
  hoursText,
  isTest,
  paceText,
  reasonText,
  startText,
  STATUS_PILLS,
  UNMATCHED_TEXT,
} from './activity-text';

interface Props {
  readonly activityId: string;
  readonly onLink: MouseEventHandler<HTMLAnchorElement>;
}

const main =
  'mx-auto box-border flex w-full max-w-[430px] flex-col gap-4 px-4 pt-4 pb-6 min-[900px]:max-w-[720px]';

/** Màn Đánh giá sau buổi chạy (T24, MWorkout). Mọi số do app tính; nhận xét AI ở thẻ riêng. */
export function ActivityReviewScreen({ activityId, onLink }: Props) {
  const [review, setReview] = useState<ActivityReview>();
  const [error, setError] = useState<string>();

  useEffect(() => {
    const controller = new AbortController();
    void fetchActivityReview(activityId, controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      if ('data' in result) setReview(result.data);
      else setError(result.error);
    });
    return () => controller.abort();
  }, [activityId]);

  const header = <StickyHeader backHref="/" backLabel="Hôm nay" onBackClick={onLink} />;
  if (!review)
    return (
      <>
        {header}
        <main className={main}>
          {error ? (
            <InfoNote tone="warn" title="Không mở được buổi chạy">
              {error}
            </InfoNote>
          ) : (
            <div role="status" className="flex items-center gap-2 text-ink-2">
              <Spinner /> Đang tải buổi chạy…
            </div>
          )}
        </main>
      </>
    );

  const { activity, metrics } = review;
  const temperature = metrics?.heat.inputs.temperature?.celsius;
  const test = isTest(review);
  return (
    <>
      {header}
      <main className={main}>
        <div>
          <p className="m-0 flex flex-wrap items-center gap-2 text-subhead text-ink-2">
            {startText(activity.startAt)}
            {temperature !== undefined && ` · ${formatNumberVi(temperature, 0)}°C`}
          </p>
          <h1 className="m-0 mt-1 text-large-title font-bold">{activity.name ?? 'Buổi chạy'}</h1>
        </div>
        <Hero review={review} />
        {review.route && <RouteCard activityId={activity.id} route={review.route} />}
        <PlanComparison metrics={metrics} />
        <div className="flex flex-col gap-2.5">
          {test && (
            <Button href="/proposals" fullWidth onClick={onLink}>
              Xem đề xuất đổi pace
            </Button>
          )}
          <Button
            href={`${activityHref(activity.id)}/checkin`}
            variant="secondary"
            fullWidth
            onClick={onLink}
          >
            Sửa RPE và cảm nhận
          </Button>
        </div>
        {metrics && metrics.kmSplits.length > 0 && <KmSplits metrics={metrics} />}
        {metrics && <KmTrends metrics={metrics} />}
        <SessionMetrics review={review} />
        <Context review={review} />
        <AiReviewCard activityId={activity.id} />
        {test && <PlanImpact />}
      </main>
    </>
  );
}

function Hero({ review }: { readonly review: ActivityReview }) {
  const { activity, metrics } = review;
  const matched = metrics?.workoutComparison?.status === 'matched';
  const cadences = metrics?.segments.status === 'ok' ? metrics.segments.value.km : [];
  const cadence = cadences.length
    ? cadences.reduce((sum, km) => sum + (km.avgCadenceSpm ?? 0), 0) /
      cadences.filter((km) => km.avgCadenceSpm !== null).length
    : null;
  const stat = (label: string, value: string) => (
    <div>
      <dt className="text-footnote text-on-cobalt">{label}</dt>
      <dd className="m-0 text-headline font-bold tabular-nums">{value}</dd>
    </div>
  );
  return (
    <HeroCard
      label="Đánh giá buổi chạy"
      source={
        matched ? (
          <Pill tone="on-cobalt">Khớp bài kế hoạch</Pill>
        ) : (
          <SourceTag source="garmin" onCobalt />
        )
      }
      value={durationText(activity.durationS)}
      unit={`${formatNumberVi(activity.distanceM / 1000, 2)} km`}
    >
      <dl className="m-0 grid grid-cols-3 gap-2">
        {activity.distanceM > 0 &&
          stat('Pace TB', paceText(activity.durationS / (activity.distanceM / 1000)))}
        {activity.avgHr !== null &&
          stat('Tim TB / max', `${activity.avgHr} / ${activity.maxHr ?? '–'}`)}
        {cadence !== null &&
          Number.isFinite(cadence) &&
          stat('Cadence', formatNumberVi(cadence, 0))}
      </dl>
    </HeroCard>
  );
}

function PlanComparison({ metrics }: { readonly metrics: ActivityMetricsV1 | null }) {
  const comparison = metrics?.workoutComparison;
  return (
    <Card title="So với kế hoạch" aside={<SourceTag source="app" />}>
      {comparison?.status === 'matched' ? (
        <ul role="list" className="m-0 flex list-none flex-col p-0">
          {comparison.results.map((result, index) => {
            const pill = STATUS_PILLS[result.status];
            const actual = actualText(result);
            return (
              <li
                key={`${result.code}-${index}`}
                className="flex items-start justify-between gap-3 border-t border-hairline py-3 first:border-t-0"
              >
                <div>
                  <h3 className="m-0 text-body font-semibold">{CRITERION_LABELS[result.code]}</h3>
                  <p className="m-0 text-subhead text-ink-2">{result.reason}</p>
                  {actual && <p className="m-0 text-subhead">Thực tế: {actual}</p>}
                </div>
                <Pill tone={pill.tone}>{pill.text}</Pill>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="m-0 text-body text-ink-2">{UNMATCHED_TEXT}</p>
      )}
    </Card>
  );
}

function KmSplits({ metrics }: { readonly metrics: ActivityMetricsV1 }) {
  const rows = metrics.kmSplits.map((split, index) => ({
    km: index + 1,
    pace: split.distanceM > 0 ? split.durationS / (split.distanceM / 1000) : null,
    hr: split.avgHr,
  }));
  const paces = rows.flatMap(({ pace }) => (pace === null ? [] : [pace]));
  const slowest = Math.max(...paces);
  const fastest = Math.min(...paces);
  const width = (pace: number) => 40 + (60 * (slowest - pace + 1)) / (slowest - fastest + 1);
  return (
    <Card
      title="Từng km"
      aside={<span className="text-footnote text-ink-2">thanh dài hơn là nhanh hơn</span>}
    >
      <table className="w-full border-collapse text-subhead">
        <thead className="sr-only">
          <tr>
            <th scope="col">Km</th>
            <th scope="col">Pace</th>
            <th scope="col">Nhịp tim</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ km, pace, hr }) => (
            <tr key={km}>
              <th scope="row" className="w-12 py-1.5 text-left text-footnote font-bold text-ink-2">
                KM {km}
              </th>
              <td className="py-1.5">
                <div className="flex items-center gap-2">
                  <div aria-hidden="true" className="h-7 flex-1 rounded-full bg-track">
                    {pace !== null && (
                      <div
                        className="h-7 rounded-full bg-cobalt"
                        style={{ width: `${width(pace)}%` }}
                      />
                    )}
                  </div>
                  <span className="w-11 text-right font-bold tabular-nums">
                    {pace === null ? '–' : paceText(pace)}
                  </span>
                </div>
              </td>
              <td className="w-12 py-1.5 text-right text-ink-2 tabular-nums">
                {hr === null ? '–' : formatNumberVi(hr, 0)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}

function FormulaRow({
  label,
  value,
  formula,
  sources,
  summary = 'Công thức',
}: {
  readonly label: string;
  readonly value: ReactNode;
  readonly formula: string;
  readonly sources: readonly string[];
  readonly summary?: string;
}) {
  return (
    <li className="flex flex-col gap-2 border-t border-hairline py-3 first:border-t-0">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-body">{label}</span>
        <span className="text-right text-body font-semibold tabular-nums">{value}</span>
      </div>
      <details className="rounded-[14px] bg-subtle px-3">
        <summary className="flex min-h-11 cursor-pointer items-center text-footnote font-bold text-cobalt">
          {summary}: {label.toLowerCase()}
        </summary>
        <p className="m-0 pb-2.5 text-footnote">{formula}</p>
        <p className="m-0 pb-2.5 text-footnote text-ink-2">Nguồn: {sources.join(', ')}.</p>
      </details>
    </li>
  );
}

function SessionMetrics({ review }: { readonly review: ActivityReview }) {
  const m = review.metrics;
  if (!m)
    return (
      <Card title="Chỉ số buổi này" aside={<SourceTag source="formula" />}>
        <p className="m-0 text-body text-ink-2">App chưa phân tích buổi này.</p>
      </Card>
    );
  const show = <T,>(
    metric: { status: string; reason?: string } & ({ status: 'ok'; value: T } | { status: string }),
    format: (value: T) => string,
  ) =>
    metric.status === 'ok' && 'value' in metric
      ? format(metric.value)
      : reasonText('reason' in metric && typeof metric.reason === 'string' ? metric.reason : '');
  return (
    <Card title="Chỉ số buổi này" aside={<SourceTag source="formula" />}>
      <ul role="list" className="m-0 flex list-none flex-col p-0">
        <FormulaRow
          label="Tải buổi tập (session-RPE)"
          value={show(m.sessionRpe, (v: number) => formatNumberVi(v, 0))}
          formula={m.sessionRpe.formula}
          sources={m.sessionRpe.source}
        />
        <FormulaRow
          label="Nhiệt độ"
          value={show(m.heat, (v: { flags: readonly string[] }) =>
            v.flags.includes('TOO_HOT')
              ? 'Quá nóng'
              : v.flags.includes('HOT')
                ? 'Nóng'
                : v.flags.includes('TEMPERATURE_UNKNOWN')
                  ? 'Chưa rõ'
                  : 'Trong ngưỡng',
          )}
          formula={m.heat.formula}
          sources={m.heat.source}
        />
        <FormulaRow
          label="Nhịp tim cùng pace so với 8 tuần"
          value={show(m.comparison, (v: { currentHr: number; deltaHr: number }) => {
            const delta = Math.round(v.deltaHr);
            const side = delta < 0 ? `thấp hơn ${-delta}` : delta > 0 ? `cao hơn ${delta}` : 'bằng';
            return `${formatNumberVi(v.currentHr, 0)} · ${side}`;
          })}
          formula={m.comparison.formula}
          sources={m.comparison.source}
          summary="Cách so sánh"
        />
        <FormulaRow
          label="Trôi nhịp tim"
          value={show(m.drift, (v: number) => `${formatNumberVi(v, 1)}%`)}
          formula={m.drift.formula}
          sources={m.drift.source}
        />
      </ul>
    </Card>
  );
}

function Context({ review }: { readonly review: ActivityReview }) {
  const health = review.health;
  const rows: [string, string][] = [];
  if (health?.sleepDurationS != null)
    rows.push(['Ngủ đêm trước', hoursText(health.sleepDurationS)]);
  if (health?.hrvMs != null) rows.push(['HRV đêm trước', `${formatNumberVi(health.hrvMs, 0)} ms`]);
  if (health?.restingHr != null)
    rows.push(['Nhịp tim nghỉ', `${formatNumberVi(health.restingHr, 0)} bpm`]);
  if (review.rpe !== null) rows.push(['RPE bạn chấm', formatNumberVi(review.rpe, 0)]);
  return (
    <Card title="Bối cảnh của bạn" aside={<SourceTag source="garmin" />}>
      {rows.length === 0 ? (
        <p className="m-0 text-body text-ink-2">Đồng hồ chưa gửi giấc ngủ hay HRV của ngày này.</p>
      ) : (
        <dl className="m-0 flex flex-col">
          {rows.map(([label, value]) => (
            <div
              key={label}
              className="flex items-baseline justify-between gap-3 border-t border-hairline py-3 first:border-t-0"
            >
              <dt className="text-body">{label}</dt>
              <dd className="m-0 text-body font-semibold tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      )}
    </Card>
  );
}

function PlanImpact() {
  return (
    <Card title="Ảnh hưởng tới plan" aside={<SourceTag source="rule" />}>
      <p className="m-0 text-body">
        Bài test là mốc để app tính lại pace các vùng. App tạo đề xuất đổi pace; plan chỉ đổi khi
        bạn duyệt.
      </p>
    </Card>
  );
}
