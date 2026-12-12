import type { CrazyPreviewResponse, GoalLevel, PlanPreviewRequest } from '@run-planner/contracts';
import {
  Button,
  CapsuleBarChart,
  Card,
  Pill,
  ScheduleList,
  ScheduleRow,
  SourceTag,
  StickyActionBar,
  formatNumberVi,
  type CapsuleBar,
} from '@run-planner/ui';
import { useState } from 'react';
import { plansApi } from './api';
import { RuleRow } from './RuleRow';
import { WorkoutWhy } from './WorkoutWhy';
import {
  blockLabel,
  compactKm,
  formatCrazyDuration,
  segmentTarget,
  shortDate,
  workoutLabel,
  type CrazyPlan,
  type CrazyWorkout,
} from './crazy-format';
import { formatPlanPace, formatPlanTime, formatPlanWeekday } from './format';

function calendarDates(start: string, end: string) {
  const day = new Date(`${start}T00:00:00Z`);
  const dates: string[] = [];
  for (let index = 0; index < 7; index += 1) {
    const date = day.toISOString().slice(0, 10);
    if (date > end) break;
    dates.push(date);
    day.setUTCDate(day.getUTCDate() + 1);
  }
  return dates;
}

function dayLabel(date: string) {
  return `${formatPlanWeekday(date)} ${shortDate(date)}`;
}

function WeeklyChart({ plan }: { plan: CrazyPlan }) {
  const average = plan.avgWeeklyKm;
  const bars: CapsuleBar[] = [
    {
      label: 'TB 4 tuần',
      value: average,
      valueText: formatNumberVi(average, 1),
      kind: 'done',
      srText: `${formatNumberVi(average, 1)} km trung bình`,
    },
    ...plan.weeks.map((week): CapsuleBar => ({
      label: `${shortDate(week.startDate)}–${shortDate(week.endDate)}`,
      value: week.distanceM / 1000,
      valueText: compactKm(week.distanceM),
      kind: 'planned',
      srText: `${compactKm(week.distanceM)} km kế hoạch`,
    })),
  ];
  const max = Math.max(...bars.map(({ value }) => value));
  const rows = Array.from({ length: Math.ceil(bars.length / 5) }, (_, index) =>
    bars.slice(index * 5, index * 5 + 5),
  );
  return (
    <Card title="Km mỗi tuần" aside={<SourceTag source="app" />}>
      <p className="m-0 text-xs text-ink-2">Khối lượng kế hoạch chưa tính race</p>
      {rows.map((row, index) => (
        <CapsuleBarChart
          key={row[0]?.label}
          title={rows.length === 1 ? 'Km mỗi tuần' : `Km mỗi tuần · nhóm ${index + 1}`}
          bars={row}
          max={max}
          unit="km"
          legend={false}
        />
      ))}
      <div className="flex flex-wrap gap-3 text-xs text-ink-2">
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="size-2.5 rounded-full bg-cobalt" />
          Trung bình 4 tuần
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className="size-2.5 rounded-full border border-dashed border-cobalt"
          />
          Kế hoạch
        </span>
      </div>
    </Card>
  );
}

function WorkoutRow({ workout, gym }: { workout: CrazyWorkout; gym?: string }) {
  const work = workout.segments.filter(({ zone }) => zone !== 'E');
  const quality = work[0] ?? workout.segments[0];
  const repeats =
    quality &&
    quality.distanceM !== null &&
    work.length > 1 &&
    work.every(({ zone, distanceM }) => zone === quality.zone && distanceM === quality.distanceM)
      ? `${formatNumberVi(work.length)} × ${compactKm(quality.distanceM)} km`
      : null;
  return (
    <>
      <ScheduleRow
        leading={
          <time dateTime={workout.date} className="w-15 shrink-0 text-xs font-semibold text-ink-2">
            {dayLabel(workout.date)}
          </time>
        }
        title={
          repeats ? `${repeats} · ${workoutLabel[workout.purpose]}` : workoutLabel[workout.purpose]
        }
        description={[
          formatCrazyDuration(
            workout.durationS,
            workout.segments.some(({ target }) => target.method === 'pace'),
          ),
          quality && segmentTarget(quality),
          gym,
        ]
          .filter(Boolean)
          .join(' · ')}
        trailing={`${compactKm(workout.distanceM)} km`}
        className="px-0"
      />
      {(workout.hard || workout.purpose === 'long_endurance') && (
        <li className="mb-2">
          <WorkoutWhy trace={workout.trace} />
        </li>
      )}
    </>
  );
}

function Week({
  week,
  plan,
  distance,
  level,
}: {
  week: NonNullable<CrazyPlan['weeks'][number]>;
  plan: CrazyPlan;
  distance: string;
  level: GoalLevel | undefined;
}) {
  const blocks = plan.blocks.filter(
    ({ startDate, endDate }) => startDate <= week.endDate && endDate >= week.startDate,
  );
  const title = blocks.map(({ kind }) => blockLabel[kind]).join(' và ');
  return (
    <Card
      title={title || 'Lịch chạy'}
      headingAs="h3"
      aside={
        <span className="shrink-0 text-xs text-ink-2">
          {shortDate(week.startDate)}–{shortDate(week.endDate)} ·{' '}
          <b>{compactKm(week.distanceM)} km</b>
        </span>
      }
    >
      <ScheduleList className="rounded-none border-0 shadow-none">
        {calendarDates(week.startDate, week.endDate).map((date) => {
          const workout = week.workouts.find((item) => item.date === date);
          const gymKinds = week.gym.filter((item) => item.date === date);
          const gym = gymKinds
            .map(({ kind }) => (kind === 'legs' ? 'Gym chân' : 'Gym phần trên'))
            .join(' · ');
          if (date === plan.race.date) {
            return (
              <ScheduleRow
                key={date}
                leading={
                  <time dateTime={date} className="w-15 shrink-0 text-xs font-bold">
                    {dayLabel(date)}
                  </time>
                }
                title={`Race ${distance}${level ? ` · ${formatPlanTime(level.timeS)}` : ''}`}
                description={level && `Pace đều ${formatPlanPace(level.paceSPerKm)}`}
                trailing={`${compactKm(plan.race.distanceM)} km`}
                active="today"
                className="rounded-xl px-2"
              />
            );
          }
          if (workout) return <WorkoutRow key={date} workout={workout} gym={gym} />;
          return (
            <ScheduleRow
              key={date}
              leading={
                <time dateTime={date} className="w-15 shrink-0 text-xs font-semibold text-ink-2">
                  {dayLabel(date)}
                </time>
              }
              title="Nghỉ chạy"
              description={gym || undefined}
              className="px-0 text-ink-2"
            />
          );
        })}
      </ScheduleList>
    </Card>
  );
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
  const [id] = useState(() => crypto.randomUUID());
  const [saving, setSaving] = useState(false);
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
  return (
    <>
      <Card as="div" className="border-cobalt! py-1">
        <details>
          <summary className="min-h-11 cursor-pointer py-3 text-sm font-bold text-cobalt">
            {passed}/{check.results.length} quy tắc đạt
            {failed > 0 && <> · {failed} quy tắc chặn không đạt</>}
          </summary>
          <ul role="list" className="m-0 p-0">
            {check.results.map((rule) => (
              <RuleRow key={rule.code} rule={rule} />
            ))}
          </ul>
        </details>
      </Card>
      <WeeklyChart plan={plan} />
      <Card title="Nguyên tắc của plan" aside={<SourceTag source="rule" />}>
        <dl className="m-0 divide-y divide-hairline text-sm">
          {plan.blocks.map(({ kind, startDate, endDate }) => (
            <div
              className="flex flex-wrap items-center justify-between gap-2 py-2"
              key={`${kind}-${startDate}`}
            >
              <dt className="font-semibold">{blockLabel[kind]}</dt>
              <dd className="m-0">
                <Pill>
                  {startDate === endDate
                    ? shortDate(startDate)
                    : `${shortDate(startDate)}–${shortDate(endDate)}`}
                </Pill>
              </dd>
            </div>
          ))}
        </dl>
        {plan.race.notes.includes('STOP_HEAVY_LEG_GYM') && (
          <p className="m-0 text-sm text-ink-2">Dừng gym chân nặng trước race.</p>
        )}
      </Card>
      <section aria-label="Lịch tập" className="flex flex-col gap-4">
        <div className="mb-0 flex flex-wrap items-center justify-between gap-2">
          <h2 className="m-0 text-base font-bold uppercase">Lịch tập</h2>
          <SourceTag source="app" />
        </div>
        {plan.weeks.map((week) => (
          <Week key={week.startDate} week={week} plan={plan} distance={distance} level={level} />
        ))}
        {!plan.weeks.some(
          ({ startDate, endDate }) => startDate <= plan.race.date && endDate >= plan.race.date,
        ) && (
          <ScheduleList aria-label="Ngày race">
            <ScheduleRow
              title={`Race ${distance}`}
              description={level && `Pace đều ${formatPlanPace(level.paceSPerKm)}`}
              leading={
                <time dateTime={plan.race.date} className="text-xs font-bold">
                  {dayLabel(plan.race.date)}
                </time>
              }
              trailing={`${compactKm(plan.race.distanceM)} km`}
              active="today"
            />
          </ScheduleList>
        )}
      </section>
      <StickyActionBar className="z-[1] -mx-5 mt-auto">
        {error && (
          <p role="alert" className="m-0 text-sm text-err">
            {error.message}
          </p>
        )}
        {needsReview ? (
          <Button fullWidth onClick={onEdit}>
            Xem lại bản nháp
          </Button>
        ) : (
          revision && (
            <Button
              fullWidth
              disabled={saving}
              onClick={() => void save()}
              className="min-h-[52px]"
            >
              Lưu bản nháp
            </Button>
          )
        )}
        <p className="m-0 text-center text-xs text-ink-2">Chưa hỗ trợ đồng bộ đồng hồ.</p>
        <Button variant="secondary" fullWidth onClick={onEdit}>
          Đổi lịch
        </Button>
      </StickyActionBar>
    </>
  );
}
