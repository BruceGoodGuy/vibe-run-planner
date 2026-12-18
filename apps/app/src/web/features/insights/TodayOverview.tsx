import type { TodayOverviewDto } from '@run-planner/contracts';
import { Button, Card, Pill, SourceTag, StatTile } from '@run-planner/ui';
import { useEffect, useState, type MouseEventHandler } from 'react';
import { formatPlanDate, formatPlanWeekday, formatShortWeekday, workoutLabel } from '../plans';
import { fetchToday } from './api';
import { formatKm, formatSleep } from './insights-format';
import { ReadinessCard } from './ReadinessCard';

type Signal = TodayOverviewDto['signals']['hrvMs'];

function signalTile(label: string, signal: Signal, format: (value: number) => string) {
  const value = signal.last === null ? 'Chưa có số đo' : format(signal.last);
  const note = signal.avg7
    ? `TB 7 ngày trước: ${format(signal.avg7.mean)}`
    : 'Chưa đủ 4 ngày đo để so';
  return <StatTile key={label} label={label} value={value} note={note} />;
}

function WeekChart({ week, today }: { week: TodayOverviewDto['week']; today: string }) {
  const max = Math.max(1, ...week.days.flatMap((day) => [day.plannedKm, day.actualKm]));
  return (
    <>
      <div className="grid grid-cols-7 items-end gap-1.5" aria-hidden="true">
        {week.days.map((day) => (
          <div key={day.date} className="flex flex-col items-center gap-1">
            <div className="relative flex h-24 w-full items-end justify-center">
              {day.plannedKm > 0 && (
                <div
                  className="absolute bottom-0 w-full max-w-7 rounded-md border border-dashed border-ink-2"
                  style={{ height: `${(day.plannedKm / max) * 100}%` }}
                />
              )}
              <div
                className="relative w-full max-w-7 rounded-md bg-cobalt"
                style={{ height: `${(day.actualKm / max) * 100}%` }}
              />
            </div>
            <span
              className={
                day.date === today ? 'text-xs font-semibold text-ink' : 'text-xs text-ink-2'
              }
            >
              {formatShortWeekday(day.date)}
            </span>
          </div>
        ))}
      </div>
      <table className="sr-only">
        <caption>Km theo ngày trong tuần</caption>
        <thead>
          <tr>
            <th scope="col">Ngày</th>
            <th scope="col">Đã chạy</th>
            <th scope="col">Kế hoạch</th>
          </tr>
        </thead>
        <tbody>
          {week.days.map((day) => (
            <tr key={day.date}>
              <th scope="row">
                {formatPlanWeekday(day.date)} {formatPlanDate(day.date)}
              </th>
              <td>{formatKm(day.actualKm)}</td>
              <td>{formatKm(day.plannedKm)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="m-0 flex flex-wrap gap-3 text-[13px] text-ink-2">
        <span className="inline-flex items-center gap-1">
          <span className="inline-block size-3 rounded-sm bg-cobalt" /> Đã chạy (km)
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="inline-block size-3 rounded-sm border border-dashed border-ink-2" /> Kế
          hoạch
        </span>
      </p>
    </>
  );
}

/** Phần đầu màn Hôm nay (T25): bài hôm nay, tín hiệu hồi phục, mức sẵn sàng (T65), tuần này. */
export function TodayOverview({ onLink }: { onLink: MouseEventHandler<HTMLAnchorElement> }) {
  const [state, setState] = useState<{ data?: TodayOverviewDto; error?: string }>({});
  useEffect(() => {
    let current = true;
    void fetchToday().then((result) => {
      if (current) setState(result);
    });
    return () => {
      current = false;
    };
  }, []);
  if (state.error) {
    return (
      <p role="alert" className="m-0 text-base text-ink-2">
        {state.error}
      </p>
    );
  }
  const data = state.data;
  if (!data) return null;
  const { plan, workout, week, signals, readiness } = data;
  return (
    <div className="grid gap-4 min-[900px]:grid-cols-2">
      <p className="m-0 text-base text-ink-2 min-[900px]:col-span-2">
        {formatPlanWeekday(data.today, true)} {formatPlanDate(data.today)}
        {plan?.week ? ` · Tuần ${plan.week.number}/${plan.week.total}` : ''}
      </p>
      <Card title="Bài hôm nay">
        {!plan ? (
          <>
            <p className="m-0 text-base text-ink-2">Chưa có plan đang áp dụng.</p>
            <Button href="/plans" variant="secondary" onClick={onLink}>
              Mở Plan
            </Button>
          </>
        ) : workout ? (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <p className="m-0 text-[22px] font-bold">
                {workout.title ?? workoutLabel[workout.purpose]}
              </p>
              {workout.hard && <Pill tone="warn">Bài nặng</Pill>}
            </div>
            <p className="m-0 text-base tabular-nums">
              {formatKm(workout.distanceM / 1000)} · khoảng {Math.round(workout.durationS / 60)}{' '}
              phút
            </p>
            <Button href={`/plans/${plan.id}`} variant="secondary" onClick={onLink}>
              Chi tiết bài trong plan
            </Button>
          </>
        ) : (
          <p className="m-0 text-base text-ink-2">Hôm nay không có bài chạy trong plan.</p>
        )}
      </Card>
      <Card
        title="Tín hiệu hồi phục"
        aside={
          <span className="flex gap-1">
            <SourceTag source="garmin" />
            <SourceTag source="rule" />
          </span>
        }
      >
        <div className="grid grid-cols-3 gap-2">
          {signalTile('Giấc ngủ', signals.sleepDurationS, formatSleep)}
          {signalTile('HRV đêm', signals.hrvMs, (value) => `${value} ms`)}
          {signalTile('Tim nghỉ', signals.restingHr, (value) => `${value} bpm`)}
        </div>
        <p className="m-0 text-[13px] text-ink-2">
          Mỗi chỉ số so với trung bình 7 ngày trước của chính bạn.
        </p>
      </Card>
      <ReadinessCard readiness={readiness} onLink={onLink} />
      <Card title="Tuần này" aside={<SourceTag source="app" />} className="min-[900px]:col-span-2">
        <p className="m-0 text-base tabular-nums">
          {formatKm(week.actualKm)} / {formatKm(week.plannedKm)} · {week.doneSessions} /{' '}
          {week.plannedSessions} buổi
        </p>
        <WeekChart week={week} today={data.today} />
      </Card>
    </div>
  );
}
