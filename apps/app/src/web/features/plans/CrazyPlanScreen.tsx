import type { CrazyPreviewResponse, GoalLevel, PlanPreviewRequest } from '@run-planner/contracts';
import {
  Button,
  Card,
  IconShield,
  ListGroup,
  ListRow,
  Pill,
  Sheet,
  SourceTag,
  formatNumberVi,
} from '@run-planner/ui';
import { useState } from 'react';
import { plansApi } from './api';
import { CrazyActions, CrazyBlocks } from './CrazyParts';
import { PlanCheckResult } from './PlanCheckScreen';
import { RaceRow, WeekChart, WeekDays } from './SavedPlanSchedule';
import {
  blockLabel,
  compactKm,
  formatCrazyDuration,
  segmentTarget,
  shortDate,
  type CrazyWorkout,
} from './crazy-format';
import { formatPlanPace, formatPlanTime } from './format';

function describeWorkout(workout: CrazyWorkout) {
  const work = workout.segments.filter(({ zone }) => zone !== 'E');
  const quality = work[0] ?? workout.segments[0];
  const repeats =
    quality &&
    quality.distanceM !== null &&
    work.length > 1 &&
    work.every(({ zone, distanceM }) => zone === quality.zone && distanceM === quality.distanceM)
      ? `${formatNumberVi(work.length)} × ${compactKm(quality.distanceM)} km`
      : null;
  return [
    repeats,
    `${compactKm(workout.distanceM)} km`,
    formatCrazyDuration(
      workout.durationS,
      workout.segments.some(({ target }) => target.method === 'pace'),
    ),
    quality && segmentTarget(quality),
  ]
    .filter(Boolean)
    .join(' · ');
}

export function CrazyPlanScreen({
  preview,
  revision,
  distance,
  level,
  onEdit,
  request,
  attemptId,
  onSaved,
}: {
  preview: CrazyPreviewResponse;
  revision?: string;
  distance: string;
  level: GoalLevel | undefined;
  onEdit: () => void;
  request: Extract<PlanPreviewRequest, { kind: 'crazy' }>;
  attemptId: string;
  onSaved: (id: string) => void;
}) {
  const { plan, check } = preview;
  const { today } = preview.setup;
  const [id] = useState(() => crypto.randomUUID());
  const [saving, setSaving] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [error, setError] = useState<Awaited<ReturnType<typeof plansApi.save>>['error']>();
  const needsReview =
    error?.code === 'plan_inputs_changed' || error?.code === 'plan_inputs_unavailable';
  async function save() {
    if (saving || !revision || needsReview) return;
    setSaving(true);
    setError(undefined);
    const result = await plansApi.save({ ...request, saveId: id, revision }, attemptId);
    if (result.data) onSaved(result.data.id);
    else {
      setSaving(false);
      setError(result.error);
    }
  }
  const passed = check.results.filter(({ status }) => status === 'pass').length;
  const failed = check.results.filter(
    ({ status, severity }) => status === 'fail' && severity === 'block',
  ).length;
  const total = check.results.length;
  const race = {
    date: plan.race.date,
    title: `Race ${distance}${level ? ` · ${formatPlanTime(level.timeS)}` : ''}`,
    description: [
      `${compactKm(plan.race.distanceM)} km`,
      level && `Pace đều ${formatPlanPace(level.paceSPerKm)}`,
    ]
      .filter(Boolean)
      .join(' · '),
  };
  return (
    <>
      <div className="-mt-3 flex flex-wrap gap-2">
        <Pill tone="warn">Chờ bạn duyệt</Pill>
        {level ? (
          <Pill>Mục tiêu {formatPlanTime(level.timeS)}</Pill>
        ) : (
          plan.benchmark.status === 'test_scheduled' && <Pill>Chờ kết quả test</Pill>
        )}
      </div>
      <div className="crazy-columns">
        <div className="crazy-column">
          <ListGroup>
            <ListRow
              icon={<IconShield size={18} />}
              title={
                passed === total
                  ? `Đạt cả ${formatNumberVi(total)} quy tắc an toàn`
                  : `${passed}/${total} quy tắc đạt`
              }
              description={
                failed > 0
                  ? `${formatNumberVi(failed)} quy tắc chặn không đạt`
                  : 'Xem từng quy tắc và số đo'
              }
              onClick={() => setRulesOpen(true)}
            />
          </ListGroup>
          <Sheet
            title="Kiểm tra quy tắc"
            desktop="drawer"
            open={rulesOpen}
            onOpenChange={setRulesOpen}
          >
            <div className="grid gap-5">
              <PlanCheckResult check={check} />
            </div>
          </Sheet>
          <div>
            <WeekChart
              plan={plan}
              averageM={plan.avgWeeklyKm * 1000}
              note="Khối lượng kế hoạch chưa tính race."
            />
          </div>
        </div>
        <div className="crazy-column">
          <Card title="Các khối" aside={<SourceTag source="app" />}>
            <CrazyBlocks plan={plan} />
            {plan.race.notes.includes('STOP_HEAVY_LEG_GYM') && (
              <p className="m-0 text-footnote text-ink-2">
                Dừng gym chân nặng trước race. <SourceTag source="rule" />
              </p>
            )}
          </Card>
        </div>
        <section aria-label="Lịch tập" className="crazy-column min-[900px]:col-start-1">
          <div className="plan-section-heading">
            <h2>Lịch tập</h2>
            <SourceTag source="app" />
          </div>
          {plan.weeks.map((week) => (
            <Card
              key={week.startDate}
              headingAs="h3"
              title={
                plan.blocks
                  .filter(
                    ({ startDate, endDate }) =>
                      startDate <= week.endDate && endDate >= week.startDate,
                  )
                  .map(({ kind }) => blockLabel[kind])
                  .join(' và ') || 'Lịch chạy'
              }
              aside={
                <span className="shrink-0 text-footnote text-ink-2">
                  {shortDate(week.startDate)}–{shortDate(week.endDate)} ·{' '}
                  <b>{compactKm(week.distanceM)} km</b>
                </span>
              }
              className="[&_.plan-day-row]:px-2! [&>.plan-week-days]:m-0!"
            >
              <WeekDays week={week} today={today} describe={describeWorkout} race={race} />
            </Card>
          ))}
          {!plan.weeks.some(
            ({ startDate, endDate }) => startDate <= race.date && endDate >= race.date,
          ) && (
            <ul role="list" aria-label="Ngày race" className="plan-week-list">
              <RaceRow {...race} />
            </ul>
          )}
        </section>
      </div>
      <CrazyActions
        note={
          <>
            {error && (
              <p role="alert" className="m-0 text-subhead text-err">
                {error.message}
              </p>
            )}
            {!revision && !needsReview && (
              <p role="alert" className="m-0 text-subhead text-err">
                Chưa lưu được bản nháp này. Bấm Đổi lịch rồi xem lại để tải bản mới.
              </p>
            )}
            <p className="m-0 text-footnote text-ink-2 min-[900px]:text-end">
              Khi đã kết nối intervals.icu, app gửi bài sau khi bạn kích hoạt plan.
            </p>
          </>
        }
      >
        <Button variant="secondary" onClick={onEdit}>
          {needsReview ? 'Xem lại bản nháp' : 'Đổi lịch'}
        </Button>
        {!needsReview && revision && (
          <Button disabled={saving} onClick={() => void save()}>
            Lưu bản nháp
          </Button>
        )}
      </CrazyActions>
    </>
  );
}
