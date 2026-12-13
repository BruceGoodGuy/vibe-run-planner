import type { GoalTier, PlanPreview, PlanWorkout } from '@run-planner/contracts';
import { Card, IconArrowRight, Pill, SourceTag, formatNumberVi } from '@run-planner/ui';
import { Fragment, useId, useState, type ReactNode } from 'react';
import { segmentTarget, shortDate, workoutLabel } from './crazy-format';
import {
  formatMinutesSeconds,
  formatPlanDate,
  formatPlanKm,
  formatPlanTime,
  formatPlanWeekday,
  formatStepDistance,
  formatWeekKm,
  PLAN_DAY_MS,
  planDateMs,
  planPhases as phases,
  weekTitle,
} from './format';
import { WorkoutWhy } from './WorkoutWhy';

type Plan = PlanPreview['plan'];
type Week = Plan['weeks'][number];
/** Liên kết sửa một bài, hoặc `null` khi bài không sửa được. */
type EditLink = (workout: PlanWorkout) => ReactNode;
type ListProps = { today?: string; editLink?: EditLink };

function WorkoutList({ week, today, editLink }: ListProps & { week: Week }) {
  return (
    <ul className="m-0 list-none divide-y divide-hairline p-0">
      {week.workouts.map((workout) => (
        <WorkoutItem key={workout.date} workout={workout} today={today} editLink={editLink} />
      ))}
      {week.gym.length > 0 && (
        <li className="px-4 py-3 text-sm">
          <strong>Lịch gym</strong>
          <span className="block text-ink-2">
            {week.gym
              .map(
                ({ date, kind }) =>
                  `${shortDate(date)} ${kind === 'legs' ? 'tập chân' : 'tập thân trên'}`,
              )
              .join(' · ')}
          </span>
        </li>
      )}
      {week.workouts.length === 0 && (
        <li className="px-4 py-3 text-sm text-ink-2">Không có bài chạy trong tuần này.</li>
      )}
    </ul>
  );
}

function WorkoutItem({ workout, today, editLink }: ListProps & { workout: PlanWorkout }) {
  return (
    <li className="px-4 py-1">
      <details>
        <summary className="min-h-11 cursor-pointer py-2 text-sm">
          <strong className="wrap-anywhere">
            {formatPlanWeekday(workout.date)} {shortDate(workout.date)} ·{' '}
            {workout.title ?? workoutLabel[workout.purpose]}
          </strong>
          <span className="mt-1 block text-ink-2">
            {formatPlanKm(workout.distanceM)} · {formatMinutesSeconds(workout.durationS)}
          </span>
          {today !== undefined && workout.date < today && (
            <span className="mt-1 block text-ink-2">Chưa đối chiếu buổi chạy</span>
          )}
        </summary>
        <ol className="my-1 pl-5 text-sm">
          {workout.segments.map((segment, i) => (
            <li key={i}>
              Vùng {segment.zone} ·{' '}
              {segment.distanceM === null
                ? formatMinutesSeconds(segment.durationS)
                : formatStepDistance(segment.distanceM)}{' '}
              · {segmentTarget(segment)}
              {segment.target.method === 'rpe' && (
                <>
                  {' '}
                  <SourceTag source="rule" />
                </>
              )}
            </li>
          ))}
        </ol>
        {editLink?.(workout)}
        <WorkoutWhy trace={workout.trace} />
      </details>
    </li>
  );
}

const phaseStyles = {
  base: { ...phases.base, fill: 'fill-rest' },
  build: { ...phases.build, fill: 'fill-cobalt' },
  peak: { ...phases.peak, fill: 'fill-quality' },
  taper: { ...phases.taper, fill: 'fill-lime' },
  race: { title: 'Race', color: 'bg-ink', fill: 'fill-ink' },
};

export function PlanPhases({ plan, currentWeek }: { plan: Plan; currentWeek?: number }) {
  const segments: { phase: keyof typeof phaseStyles; days: number }[] = [];
  for (const { phase, startDate, endDate } of plan.weeks.flatMap(({ periods }) => periods)) {
    const days = 1 + (planDateMs(endDate) - planDateMs(startDate)) / PLAN_DAY_MS;
    const previous = segments.at(-1);
    if (previous?.phase === phase) previous.days += days;
    else segments.push({ phase, days });
  }
  segments.push({ phase: 'race', days: 1 });
  const dayCount = segments.reduce((total, { days }) => total + days, 0);
  const present = [...new Set(segments.map(({ phase }) => phase))];
  let start = 0;
  return (
    <Card
      title="Giai đoạn"
      className="gap-2"
      aside={
        currentWeek !== undefined && (
          <span className="text-[13px] font-semibold text-cobalt">
            Bạn ở tuần {formatNumberVi(currentWeek + 1)}
          </span>
        )
      }
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 400 10"
        preserveAspectRatio="none"
        className="h-2.5 w-full"
      >
        {segments.map(({ days, phase }, index) => {
          const width = (400 * days) / dayCount;
          const gap = index === segments.length - 1 ? 0 : Math.min(4, width / 4);
          const x = start;
          start += width;
          return (
            <rect
              key={index}
              x={x}
              width={width - gap}
              height={10}
              rx={Math.min(5, (width - gap) / 2)}
              className={phaseStyles[phase].fill}
            />
          );
        })}
      </svg>
      <ul
        aria-label="Giai đoạn"
        className="m-0 flex list-none flex-wrap justify-between gap-x-4 gap-y-1 p-0 text-xs text-ink-2"
      >
        {present.map((phase) => (
          <li key={phase}>
            <span
              aria-hidden="true"
              className={`mr-1 inline-block size-2 rounded-full ${phaseStyles[phase].color}`}
            />
            {phaseStyles[phase].title}
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** Từ nhẹ tới nhanh. Vùng lạ đứng đầu để không bị bỏ sót khi thêm vùng mới. */
const zoneOrder = ['E', 'M', 'HM', 'T', 'I', 'R'];

export function PlanZones({ plan }: { plan: Plan }) {
  const targets = new Map<string, PlanWorkout['segments'][number]>();
  for (const week of plan.weeks) {
    for (const workout of week.workouts) {
      for (const segment of workout.segments) {
        if (!targets.has(segment.zone) && segment.zone !== 'test')
          targets.set(segment.zone, segment);
      }
    }
  }
  if (targets.size === 0) return null;
  const ordered = [...targets].sort(([a], [b]) => zoneOrder.indexOf(a) - zoneOrder.indexOf(b));
  const title = ordered.some(([, segment]) => segment.target.method === 'pace')
    ? 'Pace của bạn'
    : 'Vùng tập';
  const source = ordered.every(([, segment]) => segment.target.method === 'rpe') ? 'rule' : 'app';
  return (
    <section aria-label={title} className="grid gap-3">
      <div className="plan-section-heading">
        <h2>{title}</h2>
        <SourceTag source={source} />
      </div>
      <div className="grid grid-cols-2 gap-2">
        {ordered.map(([zone, segment]) => (
          <Card as="div" className="gap-1! p-2! min-[900px]:p-3!" key={zone}>
            <span className="flex items-center gap-1.5 text-[13px] text-ink-2">
              <span
                aria-hidden="true"
                className={`size-2 shrink-0 rounded-full ${zone === 'E' ? 'bg-easy' : zone === 'M' || zone === 'HM' ? 'bg-long' : 'bg-quality'}`}
              />
              Vùng {zone}
            </span>
            <strong
              className={
                segment.target.method === 'pace'
                  ? 'text-sm whitespace-nowrap max-[899px]:text-base min-[1100px]:text-base'
                  : 'text-sm wrap-anywhere'
              }
            >
              {segmentTarget(segment)}
            </strong>
            {source === 'app' && segment.target.method === 'rpe' && (
              <SourceTag source="rule" className="self-start" />
            )}
          </Card>
        ))}
      </div>
    </section>
  );
}

function weekState(week: Week, today?: string) {
  if (today === undefined) return undefined;
  if (week.startDate <= today && today <= week.endDate) return 'Tuần này';
  if (week.endDate < today) return 'Chưa đối chiếu buổi chạy';
  return 'Sắp tới';
}

export function PlanWeeks({
  plan,
  today,
  editLink,
  compact,
}: ListProps & { plan: Plan; compact?: boolean }) {
  const [open, setOpen] = useState<number>();
  const scheduleId = useId();
  return (
    <Card
      title={`${formatNumberVi(plan.weeks.length)} tuần tập`}
      aside={<SourceTag source="app" />}
      className="gap-2"
    >
      <div className={`divide-y divide-hairline ${compact ? '' : 'min-[1050px]:hidden'}`}>
        {plan.weeks.map((week, index) => {
          const status = weekState(week, today);
          const current = status === 'Tuần này';
          return (
            <details key={week.startDate}>
              <summary
                className={`flex min-h-14 cursor-pointer list-none items-center gap-3 rounded-lg px-2 py-2 ${current ? 'bg-lime focus-visible:outline-ink' : ''}`}
              >
                <span
                  aria-hidden="true"
                  className="grid size-8 shrink-0 place-items-center rounded-full bg-subtle text-sm font-bold"
                >
                  {formatNumberVi(index + 1)}
                </span>
                <span className="min-w-0 grow">
                  <strong className="block text-sm uppercase">
                    Tuần {formatNumberVi(index + 1)} · {weekTitle(week)}
                  </strong>
                  <span className="block text-xs">
                    {shortDate(week.startDate)} · {formatWeekKm(week.distanceM)}
                    {status && ` · ${status}`}
                  </span>
                </span>
                <IconArrowRight className={`shrink-0 ${current ? 'text-ink' : 'text-cobalt'}`} />
              </summary>
              <WorkoutList week={week} today={today} editLink={editLink} />
            </details>
          );
        })}
      </div>
      {!compact && (
        <table className="hidden w-full border-collapse text-left text-sm min-[1050px]:table">
          <thead className="text-ink-2">
            <tr>
              {['Tuần', 'Bắt đầu', 'Trọng tâm', 'Khối lượng', 'Trạng thái'].map((label) => (
                <th scope="col" key={label} className="p-2">
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {plan.weeks.map((week, index) => {
              const status = weekState(week, today);
              const expanded = index === open;
              return (
                <Fragment key={week.startDate}>
                  <tr
                    className={`border-t border-hairline ${status === 'Tuần này' ? 'bg-lime' : ''}`}
                  >
                    <th scope="row" className="px-2">
                      <button
                        type="button"
                        aria-expanded={expanded}
                        aria-controls={expanded ? scheduleId : undefined}
                        onClick={() => setOpen(expanded ? undefined : index)}
                        className="inline-flex min-h-11 min-w-11 cursor-pointer items-center gap-1 font-bold"
                      >
                        Tuần {formatNumberVi(index + 1)} <IconArrowRight size={16} />
                      </button>
                    </th>
                    <td className="p-2">{formatPlanDate(week.startDate)}</td>
                    <td className="p-2">{weekTitle(week)}</td>
                    <td className="p-2">{formatWeekKm(week.distanceM)}</td>
                    <td className="p-2">{status}</td>
                  </tr>
                  {expanded && (
                    <tr id={scheduleId}>
                      <td colSpan={5}>
                        <WorkoutList week={week} today={today} editLink={editLink} />
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      )}
    </Card>
  );
}

const tiers = { safe: 'An toàn', target: 'Mục tiêu', ambitious: 'Tham vọng' };
export function PlanGoalSummary({ plan, selectedTier }: { plan: Plan; selectedTier?: GoalTier }) {
  const goal = plan.goal;
  return (
    <Card title="Kiểm tra mục tiêu" className="bg-warn-bg!" aside={<SourceTag source="app" />}>
      {goal ? (
        <>
          <dl className="m-0 grid grid-cols-3 gap-2">
            {goal.levels.map((level) => (
              <div
                key={level.tier}
                className={selectedTier === level.tier ? 'rounded-lg bg-lime p-2 text-ink' : 'p-2'}
              >
                <dt className="text-xs text-ink-2">{tiers[level.tier]}</dt>
                <dd className="m-0 font-bold">{formatPlanTime(level.timeS)}</dd>
                {selectedTier === level.tier && (
                  <dd className="m-0 text-xs font-semibold">Đã chọn</dd>
                )}
              </div>
            ))}
          </dl>
          {goal.steps.some(
            (step) => step.code === 'HEAT_NOT_APPLIED' && step.inputs.forecastTemperatureC === null,
          ) && <p className="m-0 text-sm">Chưa có dự báo nhiệt độ lúc xuất phát.</p>}
          {goal.steps.some(
            (step) =>
              step.code === 'PROGRESS' &&
              step.inputs.suppressionReason === 'PROGRESS_SUPPRESSED_IMPORTED_PLAN',
          ) && <p className="m-0 text-sm">Plan nhập từ file không được cộng phần tiến bộ.</p>}
          {goal.steps.some(
            (step) =>
              step.code === 'PROGRESS' &&
              step.inputs.suppressionReason === 'PROGRESS_SUPPRESSED_EDITED_PLAN',
          ) && (
            <p className="m-0 text-sm">
              Có bài nặng đã sửa nhẹ đi nên mục tiêu không được cộng phần tiến bộ.
            </p>
          )}
        </>
      ) : (
        <p className="m-0 text-sm">
          {plan.advisory === 'CONSULT_DOCTOR'
            ? 'Trao đổi với bác sĩ trước khi đặt mục tiêu thời gian hoặc tập nặng.'
            : plan.goalUnavailableReason === 'MARATHON_BENCHMARK_DISTANCE'
              ? 'Cần mốc ở cự ly dài hơn để tính mục tiêu marathon.'
              : plan.goalUnavailableReason === 'CRAZY_MARATHON_FINISH_ONLY'
                ? 'Mục tiêu hiện tại là về đích an toàn.'
                : 'Cần mốc thành tích hợp lệ để tính mục tiêu thời gian.'}
        </p>
      )}
    </Card>
  );
}

export function PlanRace({
  plan,
  daysToRace,
  dark,
}: {
  plan: Plan;
  daysToRace?: number;
  dark?: boolean;
}) {
  return (
    <Card title="Ngày race" className={dark ? 'plan-race-card' : undefined}>
      <p className="m-0 text-[22px] font-semibold">
        {formatPlanWeekday(plan.race.date)} {formatPlanDate(plan.race.date)}
      </p>
      {daysToRace !== undefined && daysToRace >= 0 && (
        <p className="m-0 text-[15px]">
          <strong className="text-[34px] leading-10">{formatNumberVi(daysToRace)}</strong> ngày nữa
        </p>
      )}
      <p className="m-0 text-sm">
        {formatPlanKm(plan.race.distanceM)} <Pill>Hồ sơ</Pill>
      </p>
      {plan.race.notes.includes('STOP_HEAVY_LEG_GYM') && (
        <p className={`m-0 text-sm ${dark ? 'text-on-hero-2' : 'text-ink-2'}`}>
          Dừng gym chân nặng trước race. <SourceTag source="rule" />
        </p>
      )}
    </Card>
  );
}
