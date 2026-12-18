import type { PlanDetail, PlanWorkout } from '@run-planner/contracts';
import { Card, IconChevronRight, Pill, Sheet, SourceTag, formatNumberVi } from '@run-planner/ui';
import { useState, type ReactNode } from 'react';
import { segmentTarget, shortDate, workoutLabel } from './crazy-format';
import {
  formatMinutesSeconds,
  formatPlanDate,
  formatPlanKm,
  formatPlanWeekday,
  formatShortWeekday,
  formatStepDistance,
  formatWeekKm,
  planDateMs,
  PLAN_DAY_MS,
  planDaysRemaining,
  weekTitle,
} from './format';
import { PlanGoalSummary, PlanPhases, PlanRace, PlanZones } from './PlanSchedule';
import { WorkoutWhy } from './WorkoutWhy';

type Week = PlanDetail['plan']['weeks'][number];
type EditLink = (workout: PlanWorkout) => ReactNode;
type DayOptions = {
  today: string;
  editLink?: EditLink;
  /** Trạng thái gửi bài lên intervals.icu, hiện trong chi tiết bài. */
  pushStatus?: EditLink;
  /** Thay dòng mô tả mặc định (km và thời gian) của bài. */
  describe?: (workout: PlanWorkout) => string;
};

const weekColors = {
  past: { label: 'Tuần đã qua', color: 'fill-easy bg-easy' },
  current: { label: 'Tuần này', color: 'fill-cobalt bg-cobalt' },
  upcoming: { label: 'Sắp tới', color: 'fill-rest bg-rest' },
  race: { label: 'Tuần race', color: 'fill-quality bg-quality' },
  training: { label: 'Tuần tập', color: 'fill-cobalt bg-cobalt' },
  recovery: { label: 'Tuần giảm tải', color: 'fill-rest bg-rest' },
  taper: { label: 'Giảm dần trước race', color: 'fill-lime bg-lime' },
};

export function WeekChart({
  plan,
  today,
  averageM,
  note,
}: {
  plan: { weeks: Week[]; race: { date: string } };
  today?: string;
  /** Mức hiện tại mỗi tuần, vẽ thành đường mảnh để so. */
  averageM?: number;
  note?: ReactNode;
}) {
  const maximum = Math.max(1, averageM ?? 0, ...plan.weeks.map(({ distanceM }) => distanceM));
  const averageY = averageM === undefined ? undefined : 120 - (120 * averageM) / maximum;
  const bars = plan.weeks.map(
    (week, index) =>
      ({
        label: `T${formatNumberVi(index + 1)}`,
        meters: week.distanceM,
        kind:
          today === undefined
            ? week.periods.some(({ phase }) => phase === 'taper')
              ? 'taper'
              : week.recovery
                ? 'recovery'
                : 'training'
            : week.endDate < today
              ? 'past'
              : week.startDate <= today
                ? 'current'
                : week.startDate <= plan.race.date && plan.race.date <= week.endDate
                  ? 'race'
                  : 'upcoming',
      }) as const,
  );
  const slot = 480 / Math.max(1, bars.length);
  const width = slot * 0.75;
  const showLabel = (index: number) =>
    bars.length <= 6 || index % Math.ceil(bars.length / 5) === 0 || index === bars.length - 1;
  return (
    <Card
      className="plan-week-chart"
      aside={<SourceTag source="app" />}
      title={
        <>
          <span className="plan-chart-mobile-title">Km mỗi tuần</span>
          <span className="plan-chart-web-title">Khối lượng theo tuần</span>
        </>
      }
    >
      {bars.length ? (
        <>
          <svg
            role="img"
            aria-label={[
              'Km mỗi tuần',
              ...(averageM === undefined ? [] : [`Trung bình 4 tuần: ${formatWeekKm(averageM)}`]),
              ...bars.map(
                ({ label, meters, kind }) =>
                  `${label}: ${formatWeekKm(meters)}, ${weekColors[kind].label}`,
              ),
            ].join('; ')}
            viewBox="0 0 480 120"
            preserveAspectRatio="none"
            className="plan-week-bars"
          >
            {bars.map(({ label, meters, kind }, index) => {
              const height = Math.max(1, (120 * meters) / maximum);
              return (
                <rect
                  key={label}
                  x={index * slot + (slot - width) / 2}
                  y={120 - height}
                  width={width}
                  height={height}
                  rx={Math.min(3, height / 2)}
                  className={`${weekColors[kind].color} ${kind === 'upcoming' || kind === 'recovery' ? 'stroke-input-border' : ''}`}
                  vectorEffect="non-scaling-stroke"
                />
              );
            })}
            {averageY !== undefined && (
              <line
                x1={0}
                x2={480}
                y1={averageY}
                y2={averageY}
                className="stroke-ink"
                strokeDasharray="4 4"
                vectorEffect="non-scaling-stroke"
              />
            )}
          </svg>
          <div className="plan-week-axis" aria-hidden="true">
            {bars.map(({ label, kind }, index) => (
              <span
                key={label}
                className={kind === 'current' ? 'text-ink font-semibold' : undefined}
              >
                {showLabel(index)
                  ? label
                  : bars.length <= 16 && <span className="max-[899px]:hidden">{label}</span>}
              </span>
            ))}
          </div>
          <ul role="list" className="plan-chart-legend">
            {[...new Set(bars.map(({ kind }) => kind))].map((kind) => (
              <li key={kind}>
                <span
                  aria-hidden="true"
                  className={`inline-block size-2.5 rounded-full ${weekColors[kind].color}`}
                />{' '}
                {weekColors[kind].label}
              </li>
            ))}
            {averageM !== undefined && <li>Nét đứt: trung bình 4 tuần {formatWeekKm(averageM)}</li>}
          </ul>
          {note && <p className="m-0 text-footnote text-ink-2">{note}</p>}
        </>
      ) : (
        <p className="m-0 text-sm text-ink-2">Chưa có tuần tập.</p>
      )}
    </Card>
  );
}

function WorkoutDetail({ workout, push }: { workout: PlanWorkout; push?: ReactNode }) {
  const seconds = workout.segments.reduce((total, segment) => total + segment.durationS, 0);
  let end = 0;
  const segments = [];
  for (const segment of workout.segments) {
    const width = (400 * segment.durationS) / seconds;
    segments.push({ zone: segment.zone, start: end, width: width * 0.96 });
    end += width;
  }
  const segmentName = (zone: PlanWorkout['segments'][number]['zone']) => `Vùng ${zone}`;
  return (
    <div className="plan-workout-detail">
      <div className="flex flex-wrap items-center gap-2">
        <Pill tone={workout.hard ? 'warn' : 'good'}>{workoutLabel[workout.purpose]}</Pill>
        <span className="text-[15px] text-ink-2">
          {formatPlanWeekday(workout.date)} {formatPlanDate(workout.date)}
        </span>
      </div>
      <dl className="plan-workout-stats">
        <div>
          <dt>
            {workout.segments.some(({ target }) => target.method === 'pace')
              ? 'Thời gian'
              : 'Thời gian tối đa'}
          </dt>
          <dd>{formatMinutesSeconds(workout.durationS)}</dd>
        </div>
        <div>
          <dt>Quãng đường</dt>
          <dd>{formatPlanKm(workout.distanceM)}</dd>
        </div>
      </dl>
      {push}
      <Card title="Cấu trúc bài" aside={<SourceTag source="app" />} className="plan-workout-card">
        <svg
          role="img"
          aria-label={workout.segments
            .map(({ zone, durationS }) => `${segmentName(zone)} ${formatMinutesSeconds(durationS)}`)
            .join('; ')}
          viewBox="0 0 400 70"
          preserveAspectRatio="none"
          className="block h-20 w-full"
        >
          {segments.map(({ zone, start, width }, index) => {
            const height = zone === 'E' ? 24 : 64;
            return (
              <rect
                key={index}
                x={start}
                width={width}
                y={70 - height}
                height={height}
                rx={2}
                className={zone === 'E' ? 'fill-easy' : 'fill-quality'}
              />
            );
          })}
        </svg>
        <ul role="list" className="plan-chart-legend">
          {[...new Set(segments.map(({ zone }) => zone))].map((zone) => (
            <li key={zone}>
              <span
                aria-hidden="true"
                className={`inline-block size-2.5 rounded-full ${zone === 'E' ? 'bg-easy' : 'bg-quality'}`}
              />{' '}
              {segmentName(zone)}
            </li>
          ))}
        </ul>
      </Card>
      <section aria-label="Các bước" className="grid gap-3">
        <div className="plan-section-heading">
          <h3>Các bước</h3>
          <SourceTag source="app" />
        </div>
        <ol className="plan-workout-segments" role="list">
          {workout.segments.map((segment, index) => (
            <li key={index}>
              <span
                aria-hidden="true"
                className={segment.zone === 'E' ? 'bg-easy' : 'bg-quality'}
              />
              <div>
                <strong>{segmentName(segment.zone)}</strong>
                <p>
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
                </p>
              </div>
            </li>
          ))}
        </ol>
      </section>
      <WorkoutWhy trace={workout.trace} />
    </div>
  );
}

function DayDate({ date }: { date: string }) {
  const day = shortDate(date);
  return (
    <time className="plan-day-date" dateTime={date}>
      <span aria-hidden="true">
        {formatShortWeekday(date)} {day}
      </span>
      <span className="sr-only">
        {formatPlanWeekday(date, true)} {day}
      </span>
    </time>
  );
}

function WorkoutRow({
  workout,
  today,
  editLink,
  pushStatus,
  describe,
}: DayOptions & { workout: PlanWorkout }) {
  const title = workout.title ?? workoutLabel[workout.purpose];
  const current = workout.date === today;
  const subtype =
    workout.purpose === 'long_endurance' ? 'bg-long' : workout.hard ? 'bg-quality' : 'bg-easy';
  return (
    <li>
      <Sheet
        title={<span className="wrap-anywhere">{title}</span>}
        desktop="drawer"
        footer={editLink?.(workout)}
        trigger={
          <button type="button" className={`plan-day-row ${current ? 'plan-day-current' : ''}`}>
            <DayDate date={workout.date} />
            <span aria-hidden="true" className={`plan-day-marker ${subtype}`} />
            <span className="min-w-0 grow">
              <span className="block wrap-anywhere">{title}</span>
              <span className="plan-day-description">
                {describe?.(workout) ??
                  `${formatPlanKm(workout.distanceM)} · ${formatMinutesSeconds(workout.durationS)}`}{' '}
                {current && '· Hôm nay'} {workout.date < today && '· Chưa đối chiếu buổi chạy'}
              </span>
            </span>
            <IconChevronRight size={16} className="shrink-0 text-ink-2" />
          </button>
        }
      >
        <WorkoutDetail workout={workout} push={pushStatus?.(workout)} />
      </Sheet>
    </li>
  );
}

export function RaceRow({
  date,
  title,
  description,
}: {
  date: string;
  title: string;
  description?: string;
}) {
  return (
    <li className="plan-day-row plan-day-current">
      <DayDate date={date} />
      <span aria-hidden="true" className="plan-day-marker bg-ink" />
      <span className="min-w-0 grow">
        <strong className="block font-semibold">{title}</strong>
        {description && <span className="plan-day-description">{description}</span>}
      </span>
    </li>
  );
}

export function WeekDays({
  week,
  race,
  ...options
}: DayOptions & { week: Week; race?: { date: string; title: string; description?: string } }) {
  const days = Array.from(
    {
      length: Math.min(
        7,
        Math.max(0, 1 + (planDateMs(week.endDate) - planDateMs(week.startDate)) / PLAN_DAY_MS),
      ),
    },
    (_, index) =>
      new Date(planDateMs(week.startDate) + PLAN_DAY_MS * index).toISOString().slice(0, 10),
  );
  return (
    <ul role="list" className="plan-week-days">
      {days.map((date) => {
        if (race?.date === date) return <RaceRow key={date} {...race} />;
        const workout = week.workouts.find((run) => run.date === date);
        if (workout) return <WorkoutRow key={date} workout={workout} {...options} />;
        const gym = week.gym.filter((item) => item.date === date);
        return (
          <li key={date} className="plan-day-row plan-day-rest">
            <DayDate date={date} />
            <span aria-hidden="true" className="plan-day-marker bg-rest" />
            <span>
              {gym.length
                ? gym
                    .map(({ kind }) => (kind === 'legs' ? 'Gym chân' : 'Gym thân trên'))
                    .join(' · ')
                : 'Nghỉ'}
            </span>
          </li>
        );
      })}
      {week.gym.length > 0 && (
        <li className="px-4 py-2 text-[13px] text-ink-2">
          <strong>Lịch gym</strong> ·{' '}
          {week.gym
            .map(
              ({ date, kind }) =>
                `${shortDate(date)} ${kind === 'legs' ? 'tập chân' : 'tập thân trên'}`,
            )
            .join(' · ')}
        </li>
      )}
      {!week.workouts.length && (
        <li className="px-4 py-2 text-[13px] text-ink-2">Không có bài chạy trong tuần này.</li>
      )}
    </ul>
  );
}

export function SavedPlanSchedule({
  draft,
  editLink,
  pushStatus,
  weekLink,
}: {
  draft: PlanDetail;
  editLink: EditLink;
  pushStatus: EditLink;
  /** Lối vào màn đổi lịch tuần (T19); null khi tuần không đổi được. */
  weekLink?: (week: PlanDetail['plan']['weeks'][number], index: number) => ReactNode;
}) {
  const { plan, today } = draft;
  const currentWeek = plan.weeks.findIndex(
    ({ startDate, endDate }) => startDate <= today && today <= endDate,
  );
  const [expanded, setExpanded] = useState<number | undefined>(() =>
    currentWeek >= 0 && window.matchMedia('(min-width: 900px)').matches ? currentWeek : undefined,
  );
  return (
    <div className="saved-plan-schedule">
      <WeekChart plan={draft.plan} today={draft.today} />
      <div className="plan-schedule-main">
        <div className="plan-schedule-phases">
          <PlanPhases plan={plan} currentWeek={currentWeek < 0 ? undefined : currentWeek} />
        </div>
        <section className="plan-schedule-weeks" aria-label="Các tuần">
          <div className="plan-section-heading">
            <h2>Các tuần</h2>
            <SourceTag source="app" />
          </div>
          <ul role="list" className="plan-week-list">
            {plan.weeks.map((week, index) => (
              <li key={week.startDate}>
                <button
                  type="button"
                  aria-expanded={expanded === index}
                  className="plan-week-toggle"
                  onClick={() => setExpanded(expanded === index ? undefined : index)}
                >
                  <span
                    className={`plan-week-index ${currentWeek === index ? 'bg-cobalt text-on-tint' : 'bg-track text-ink'}`}
                    aria-hidden="true"
                  >
                    {formatNumberVi(index + 1)}
                  </span>
                  <span className="min-w-0 grow">
                    <span className="block">
                      Tuần {formatNumberVi(index + 1)} ·{' '}
                      {expanded === index
                        ? `${shortDate(week.startDate)} đến ${shortDate(week.endDate)}`
                        : weekTitle(week)}
                    </span>
                    <span className="plan-day-description">
                      {expanded === index ? weekTitle(week) : shortDate(week.startDate)} ·{' '}
                      {formatWeekKm(week.distanceM)}{' '}
                      {week.endDate < today && '· Chưa đối chiếu buổi chạy'}{' '}
                      {expanded === index && `· ${formatNumberVi(week.workouts.length)} buổi`}
                    </span>
                  </span>
                  {currentWeek === index && <Pill tone="cobalt">Tuần này</Pill>}
                  <IconChevronRight size={16} className="shrink-0 text-ink-2" />
                </button>
                {expanded === index && (
                  <>
                    {weekLink?.(week, index)}
                    <WeekDays
                      week={week}
                      today={today}
                      editLink={editLink}
                      pushStatus={pushStatus}
                    />
                  </>
                )}
              </li>
            ))}
          </ul>
        </section>
      </div>
      <aside className="plan-schedule-side">
        <div className="plan-schedule-race">
          <PlanRace plan={plan} daysToRace={planDaysRemaining(draft)} dark />
          <PlanGoalSummary
            plan={plan}
            selectedTier={draft.kind === 'crazy' ? draft.request.goalTier : undefined}
          />
        </div>
        <div className="plan-schedule-zones">
          <PlanZones plan={plan} />
        </div>
      </aside>
    </div>
  );
}
