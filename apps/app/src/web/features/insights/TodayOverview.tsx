import type { TodayOverviewDto } from '@run-planner/contracts';
import {
  Button,
  Card,
  IconArrowDown,
  IconArrowUp,
  IconHeart,
  IconMoon,
  IconPulse,
  Pill,
  SourceTag,
  Sparkline,
} from '@run-planner/ui';
import { useEffect, useState, type ComponentType, type MouseEventHandler } from 'react';
import { formatPlanDate, formatPlanWeekday, formatShortWeekday, workoutLabel } from '../plans';
import { fetchToday } from './api';
import { formatKm, formatSleep } from './insights-format';
import { ReadinessCard } from './ReadinessCard';

type Signal = TodayOverviewDto['signals']['hrvMs'];

/**
 * Ô tín hiệu hồi phục (T66): biểu tượng, số hôm nay, mũi tên so với TB 7 ngày trước và đường xu
 * hướng 14 ngày. Màu mũi tên theo chiều có lợi của chỉ số (tim nghỉ giảm là tốt), không phải
 * đánh giá: mức sẵn sàng mới là kết luận.
 */
function SignalTile({
  label,
  icon: Icon,
  signal,
  format,
  higherIsBetter,
}: {
  label: string;
  icon: ComponentType<{ size?: number }>;
  signal: Signal;
  format: (value: number) => string;
  higherIsBetter: boolean;
}) {
  const value = signal.last === null ? 'Chưa có số đo' : format(signal.last);
  const note = signal.avg7
    ? `TB 7 ngày trước: ${format(signal.avg7.mean)}`
    : 'Chưa đủ 4 ngày đo để so';
  const delta = signal.last !== null && signal.avg7 ? signal.last - signal.avg7.mean : null;
  const better = delta !== null && delta !== 0 && delta > 0 === higherIsBetter;
  const Arrow = delta !== null && delta > 0 ? IconArrowUp : IconArrowDown;
  return (
    <div className="grid min-w-0 content-start gap-1 rounded-2xl bg-subtle p-3">
      <p className="m-0 flex items-center gap-1 text-[13px] text-ink-2">
        <Icon size={16} />
        {label}
      </p>
      <p className="m-0 flex flex-wrap items-center gap-x-1 text-[22px] font-bold tabular-nums">
        {value}
        {delta !== null && delta !== 0 && (
          <span
            className={`inline-flex items-center text-[13px] font-semibold ${better ? 'text-good' : 'text-warn'}`}
          >
            <Arrow size={14} />
            <span className="sr-only">
              {delta > 0 ? 'cao hơn' : 'thấp hơn'} trung bình 7 ngày trước
            </span>
          </span>
        )}
      </p>
      <Sparkline values={signal.series} />
      <p className="m-0 text-[13px] text-ink-2">{note}</p>
    </div>
  );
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
      <div className="sr-only">
        <table>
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
      </div>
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
              {workout.paced
                ? `${formatKm(workout.distanceM / 1000)} · khoảng ${Math.round(workout.durationS / 60)} phút`
                : `Tối đa ${Math.floor(workout.durationS / 60)} phút hoặc ${formatKm(workout.distanceM / 1000)}`}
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
          <SignalTile
            label="Giấc ngủ"
            icon={IconMoon}
            signal={signals.sleepDurationS}
            format={formatSleep}
            higherIsBetter
          />
          <SignalTile
            label="HRV đêm"
            icon={IconPulse}
            signal={signals.hrvMs}
            format={(value) => `${value} ms`}
            higherIsBetter
          />
          <SignalTile
            label="Tim nghỉ"
            icon={IconHeart}
            signal={signals.restingHr}
            format={(value) => `${value} bpm`}
            higherIsBetter={false}
          />
        </div>
        <p className="m-0 text-[13px] text-ink-2">
          Mũi tên so với trung bình 7 ngày trước của chính bạn; đường nhỏ là 14 ngày gần nhất.
        </p>
      </Card>
      <ReadinessCard
        readiness={readiness}
        today={!plan || !workout ? 'none' : workout.hard ? 'hard' : 'easy'}
        onLink={onLink}
      />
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
