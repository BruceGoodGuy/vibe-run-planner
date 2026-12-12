import type {
  CrazyPreviewRequest,
  CrazyPreviewResponse,
  CrazyTooLong,
} from '@run-planner/contracts';
import {
  Button,
  Card,
  Field,
  HeroCard,
  Pill,
  SOURCE_LABELS,
  SelectField,
  Segmented,
  SourceTag,
  StickyActionBar,
  formatNumberVi,
} from '@run-planner/ui';
import type { ReactNode } from 'react';
import { RuleRow } from './RuleRow';
import {
  compactKm,
  raceDistances,
  shortDate,
  weekdayLabels,
  type RaceDistance,
  type CrazyPlan,
} from './crazy-format';
import { formatPlanDate, formatPlanTime, formatPlanWeekday } from './format';

type Limits = CrazyPreviewResponse['setup']['limits'];
type Choice = NonNullable<CrazyPreviewRequest['benchmarkChoice']>;

const flagLabels: Record<CrazyPlan['benchmark']['flags'][number]['code'], string> = {
  IN_FUTURE: 'Ngày ghi nhận mốc nằm trong tương lai.',
  STALE: 'Mốc đã quá hạn.',
  TOO_SHORT: 'Cự ly mốc quá ngắn.',
  NOT_MAX_EFFORT: 'Mốc chưa phản ánh một buổi chạy hết sức.',
  HILLY: 'Đường chạy có quá nhiều dốc.',
  GPS_UNRELIABLE: 'GPS của buổi chạy thiếu ổn định.',
  HOT: 'Nhiệt độ cao có thể làm chậm thành tích.',
  TOO_HOT: 'Nhiệt độ buổi chạy vượt ngưỡng dùng làm mốc.',
  TEMPERATURE_UNKNOWN: 'Chưa có nhiệt độ của buổi chạy.',
  SHORT_SLEEP: 'Bạn ngủ chưa đủ trước buổi chạy.',
  LEG_GYM_48H: 'Buổi gym chân quá gần buổi chạy.',
};
const missingFlagLabels: Partial<typeof flagLabels> = {
  HILLY: 'Chưa có dữ liệu độ cao của buổi chạy.',
  SHORT_SLEEP: 'Chưa có dữ liệu giấc ngủ trước buổi chạy.',
  LEG_GYM_48H: 'Chưa có dữ liệu gym chân trước buổi chạy.',
};

function BranchRules({ limits, distance }: { limits: Limits; distance: string }) {
  const { crazyMinDays, standardMinDays, marathonMinLongRunKm } = limits;
  const rows = [
    [
      `Dưới ${crazyMinDays} ngày`,
      'Chỉ taper. Nếu còn mốc hợp lệ, app dùng mốc đó để tính mục tiêu.',
    ],
    [
      `${crazyMinDays}–${standardMinDays - 1} ngày`,
      'Crazy mode. App xếp test và hồi phục khi đủ thời gian trước taper.',
    ],
    [`Từ ${standardMinDays} ngày`, 'Lập plan thường để có đủ các giai đoạn.'],
    [
      'Full marathon',
      `Nếu chạy dài nhất dưới ${marathonMinLongRunKm} km, ưu tiên về đích an toàn và cân nhắc HM.`,
    ],
  ];
  return (
    <Card title={`Khi nào app đổi cách làm · ${distance}`} aside={<SourceTag source="rule" />}>
      <dl className="m-0 divide-y divide-hairline text-sm">
        {rows.map(([label, description]) => (
          <div key={label} className="grid grid-cols-[6rem_1fr] items-center gap-3 py-3">
            <dt className="font-bold">{label}</dt>
            <dd className="m-0">{description}</dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}

function Countdown({ plan, distance }: { plan: CrazyPlan; distance: string }) {
  const test = plan.benchmark.status === 'test_scheduled' ? plan.benchmark.test : null;
  const build = plan.blocks.some(({ kind }) => kind === 'build');
  return (
    <HeroCard
      label="Tới race"
      source={
        <div className="flex flex-wrap justify-end gap-2">
          <Pill tone="on-cobalt">{SOURCE_LABELS.app}</Pill>
          <Pill tone="on-cobalt">
            {formatPlanWeekday(plan.race.date)} {formatPlanDate(plan.race.date)}
          </Pill>
        </div>
      }
      value={
        <span className="flex flex-wrap items-baseline gap-x-2">
          <span className="text-[48px]">{formatNumberVi(plan.daysToRace)}</span>
          <span className="text-base tracking-normal">
            ngày · {distance} {compactKm(plan.race.distanceM)} km
          </span>
        </span>
      }
    >
      <div aria-hidden="true" className="flex items-center gap-1">
        {test && <span className="size-3.5 rounded-full bg-on-tint" />}
        {build && <span className="h-3.5 flex-1 rounded-full bg-data-200" />}
        <span className="h-3.5 flex-1 rounded-full bg-data-400" />
        <span className="size-3.5 rounded-full bg-lime" />
      </div>
      <p className="m-0 text-sm text-on-cobalt">
        {test && `Test ${shortDate(test.date)} · `}
        {build && 'Tăng tải · '}Taper từ {shortDate(plan.taper.startDate)}
      </p>
    </HeroCard>
  );
}

export function CrazySetup({
  distance,
  date,
  preview,
  profile,
  tooLong,
  pending,
  choice,
  longRun,
  error,
  onDistance,
  onDate,
  onChoice,
  onLongRun,
  onContinue,
  onRetry,
}: {
  distance: RaceDistance;
  date: string;
  preview: CrazyPreviewResponse | null;
  profile: CrazyPreviewResponse | null;
  tooLong: CrazyTooLong | null;
  pending: boolean;
  choice: CrazyPreviewRequest['benchmarkChoice'];
  longRun: CrazyPreviewRequest['longRunWeekday'];
  error: string | null;
  onDistance: (value: RaceDistance) => void;
  onDate: (value: string) => void;
  onChoice: (choice: Choice) => void;
  onLongRun: (day: NonNullable<CrazyPreviewRequest['longRunWeekday']>) => void;
  onContinue: () => void;
  onRetry: () => void;
}) {
  const label = raceDistances.find(({ value }) => value === distance)?.label ?? '';
  const setup = profile?.setup;
  const benchmark = setup?.benchmark;
  const plan = profile?.plan;
  const readiness = profile?.check.results.find(({ code }) => code === 'V01');
  const limits = preview?.setup.limits ?? tooLong?.limits;
  const planBenchmark = preview?.plan.benchmark;
  const action =
    planBenchmark?.status === 'test_scheduled'
      ? 'Xếp ngày test'
      : planBenchmark?.status === 'reuse'
        ? 'Xem mốc thành tích'
        : 'Xem phương án test';

  return (
    <>
      <Card as="div">
        <Segmented label="Cự ly" options={raceDistances} value={distance} onChange={onDistance} />
        <Field
          className="min-w-0"
          label="Ngày race"
          type="date"
          value={date}
          onChange={(event) => onDate(event.currentTarget.value)}
        />
      </Card>
      {pending && (
        <p role="status" className="m-0 text-sm text-ink-2">
          Đang tính bản xem trước…
        </p>
      )}
      {error && (
        <Card as="div">
          <p role="alert" className="m-0 text-sm text-err">
            {error}
          </p>
          {!tooLong && (
            <Button variant="secondary" onClick={onRetry}>
              Thử lại
            </Button>
          )}
        </Card>
      )}
      {preview && <Countdown plan={preview.plan} distance={label} />}
      {setup && plan && (
        <>
          <Card title="Thể lực hiện tại" aside={<SourceTag source="app" />}>
            <dl className="m-0 grid grid-cols-2 gap-2">
              <Metric label="Km/tuần TB 4 tuần">{formatNumberVi(plan.avgWeeklyKm, 1)} km</Metric>
              <Metric label="Buổi chạy dài nhất">{formatNumberVi(setup.longestRunKm, 1)} km</Metric>
            </dl>
            {benchmark && (
              <p className="m-0 border-t border-hairline pt-3 text-sm">
                Mốc {shortDate(benchmark.date)} · {compactKm(benchmark.distanceM)} km ·{' '}
                {formatPlanTime(Math.round(benchmark.timeS))}
                {benchmark.temperatureC !== undefined &&
                  ` · ${formatNumberVi(benchmark.temperatureC, 1)}°C`}
              </p>
            )}
            {plan.benchmark.flags.length > 0 && (
              <ul className="m-0 list-disc rounded-xl bg-warn-bg py-2 pr-3 pl-8 text-sm text-warn">
                {plan.benchmark.flags.map(({ code, actual }) => (
                  <li key={code}>
                    {(actual === null && missingFlagLabels[code]) || flagLabels[code]}
                  </li>
                ))}
              </ul>
            )}
            {benchmark?.usable && plan.branch === 'crazy' && plan.advisory !== 'CONSULT_DOCTOR' && (
              <Segmented
                label="Lựa chọn mốc"
                hideLabel
                options={[
                  { value: 'retest', label: 'Test lại' },
                  { value: 'reuse', label: 'Dùng lại' },
                ]}
                value={choice ?? setup.benchmarkChoice}
                onChange={onChoice}
              />
            )}
            {setup.benchmarkChoice === 'retest' && plan.benchmark.status === 'reuse' && (
              <p className="m-0 text-sm text-ink-2">
                Lịch hiện tại không đủ chỗ cho test và hồi phục. App dùng lại mốc này.
              </p>
            )}
          </Card>
          {readiness && (
            <Card as="div" className="border-cobalt! py-1">
              <details>
                <summary className="min-h-11 cursor-pointer py-3 text-sm font-bold text-cobalt">
                  Dữ liệu lập plan
                  {readiness.actual !== null && readiness.threshold.min !== null && (
                    <>
                      {' '}
                      · {readiness.actual}/{readiness.threshold.min} nhóm còn hạn
                    </>
                  )}
                </summary>
                <ul role="list" className="m-0 p-0">
                  <RuleRow rule={readiness} />
                </ul>
              </details>
            </Card>
          )}
          <Card title="Số buổi chạy mỗi tuần" aside={<SourceTag source="app" />}>
            <p className="m-0">
              <b>{setup.availableWeekdays.length} buổi</b> theo lịch rảnh
            </p>
            <SelectField
              label="Ngày chạy dài"
              value={longRun ?? setup.longRunWeekday}
              onChange={(event) => {
                const day = setup.availableWeekdays.find(
                  (weekday) => String(weekday) === event.currentTarget.value,
                );
                if (day !== undefined) onLongRun(day);
              }}
            >
              {setup.availableWeekdays.map((day) => (
                <option key={day} value={day}>
                  {weekdayLabels[day]}
                </option>
              ))}
            </SelectField>
          </Card>
        </>
      )}
      {limits && <BranchRules limits={limits} distance={label} />}
      <StickyActionBar className="z-[1] -mx-5 mt-auto">
        <Button
          className="min-h-[52px]"
          fullWidth
          disabled={!preview || pending}
          onClick={onContinue}
        >
          {action}
        </Button>
      </StickyActionBar>
    </>
  );
}

function Metric({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-ink-2">{label}</dt>
      <dd className="m-0 text-xl font-bold">{children}</dd>
    </div>
  );
}
