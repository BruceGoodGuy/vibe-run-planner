import type {
  CrazyPreviewRequest,
  CrazyPreviewResponse,
  CrazyTooLong,
} from '@run-planner/contracts';
import {
  Button,
  Card,
  DateField,
  IconSparkles,
  SelectField,
  Segmented,
  SourceTag,
  StatTile,
  formatNumberVi,
} from '@run-planner/ui';
import type { ReactNode } from 'react';
import { vietnamDate } from '../../lib/vietnam-date';
import { CrazyActions, CrazyBlocks } from './CrazyParts';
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
    <Card title={`Cách làm theo số ngày · ${distance}`} aside={<SourceTag source="rule" />}>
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

function Countdown({ preview, distance }: { preview: CrazyPreviewResponse; distance: string }) {
  const { plan, setup } = preview;
  const { crazyMinDays, standardMinDays } = setup.limits;
  return (
    <Card title="Tới race" aside={<SourceTag source="app" />}>
      <div>
        <p className="m-0 text-title-3 font-semibold">
          {formatPlanWeekday(plan.race.date)} {formatPlanDate(plan.race.date)}
        </p>
        <p className="m-0 text-subhead text-ink-2">
          Còn {formatNumberVi(plan.daysToRace)} ngày · {distance} {compactKm(plan.race.distanceM)}{' '}
          km
        </p>
      </div>
      <CrazyBlocks plan={plan} />
      <p className="m-0 text-footnote text-ink-2">
        {plan.daysToRace < crazyMinDays
          ? `Còn dưới ${formatNumberVi(crazyMinDays)} ngày, app chỉ xếp phần giảm tải còn lại.`
          : `App hỗ trợ ${distance} trong khoảng ${formatNumberVi(crazyMinDays)}–${formatNumberVi(standardMinDays - 1)} ngày.`}
      </p>
    </Card>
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
  children,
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
  /** Nút xử lý lỗi, đặt ngay dưới thông báo. */
  children?: ReactNode;
}) {
  const label = raceDistances.find(({ value }) => value === distance)?.label ?? '';
  const setup = profile?.setup;
  const benchmark = setup?.benchmark;
  const plan = profile?.plan;
  const readiness = profile?.check.results.find(({ code }) => code === 'V01');
  const limits = preview?.setup.limits ?? tooLong?.limits;
  const planBenchmark = preview?.plan.benchmark;
  const now = new Date();
  const action =
    planBenchmark?.status === 'test_scheduled'
      ? 'Xếp ngày test'
      : planBenchmark?.status === 'reuse'
        ? 'Xem mốc thành tích'
        : 'Xem phương án test';

  return (
    <>
      <div className="crazy-columns">
        <div className="crazy-column">
          <section
            aria-label="Giới thiệu Crazy mode"
            className="grid gap-2 rounded-[20px] bg-hero p-[18px] text-on-hero"
          >
            <div className="flex items-center gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-data-50 text-cobalt">
                <IconSparkles size={22} />
              </span>
              <h2 className="m-0 text-title-3 font-semibold">Race gần vẫn có plan</h2>
            </div>
            <p className="m-0 text-subhead text-on-hero-2">
              App lấy sức hiện tại và lịch rảnh của bạn, tính mục tiêu và xếp lịch từng ngày tới
              race. Plan chỉ áp dụng khi bạn kích hoạt.
            </p>
          </section>
          <Segmented
            label="Cự ly"
            options={raceDistances}
            value={distance}
            onChange={onDistance}
            className="[&>legend]:mb-3 [&>legend]:px-1 [&>legend]:text-title-3 [&>legend]:font-semibold [&>legend]:text-ink"
          />
          <div className="rounded-2xl bg-card">
            <DateField
              label="Ngày race"
              appearance="row"
              value={date}
              today={vietnamDate(now)}
              min={vietnamDate(new Date(now.getTime() + 86_400_000))}
              onChange={onDate}
            />
          </div>
          {pending && (
            <p role="status" className="m-0 text-subhead text-ink-2">
              Đang tính bản xem trước…
            </p>
          )}
          {error && (
            <Card as="div">
              <p role="alert" className="m-0 text-subhead text-err">
                {error}
              </p>
              {!tooLong && (
                <Button variant="secondary" onClick={onRetry}>
                  Thử lại
                </Button>
              )}
            </Card>
          )}
          {children}
        </div>
        <div className="crazy-column min-[900px]:row-span-2 max-[899px]:contents!">
          {preview && (
            <div className="max-[899px]:order-1">
              <Countdown preview={preview} distance={label} />
            </div>
          )}
          {limits && (
            <div className="max-[899px]:order-3">
              <BranchRules limits={limits} distance={label} />
            </div>
          )}
        </div>
        {setup && plan && (
          <div className="crazy-column max-[899px]:order-2">
            <Card title="Sức hiện tại" aside={<SourceTag source="app" />}>
              <div className="grid grid-cols-2 gap-2.5">
                <StatTile
                  label="Km mỗi tuần"
                  value={`${formatNumberVi(plan.avgWeeklyKm, 1)} km`}
                  note="Trung bình 4 tuần"
                />
                <StatTile
                  label="Chạy dài nhất"
                  value={`${formatNumberVi(setup.longestRunKm, 1)} km`}
                  note="Trong 4 tuần"
                />
                {benchmark && (
                  <StatTile
                    label={`Mốc ${compactKm(benchmark.distanceM)} km`}
                    value={formatPlanTime(Math.round(benchmark.timeS))}
                    note={[
                      shortDate(benchmark.date),
                      benchmark.temperatureC !== undefined &&
                        `${formatNumberVi(benchmark.temperatureC, 1)}°C`,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  />
                )}
              </div>
              {plan.benchmark.flags.length > 0 && (
                <ul className="m-0 list-disc rounded-xl bg-warn-bg py-2 pr-3 pl-8 text-subhead text-warn">
                  {plan.benchmark.flags.map(({ code, actual }) => (
                    <li key={code}>
                      {(actual === null && missingFlagLabels[code]) || flagLabels[code]}
                    </li>
                  ))}
                </ul>
              )}
              {benchmark?.usable &&
                plan.branch === 'crazy' &&
                plan.advisory !== 'CONSULT_DOCTOR' && (
                  <Segmented
                    label="Lựa chọn mốc"
                    options={[
                      { value: 'retest', label: 'Test lại' },
                      { value: 'reuse', label: 'Dùng lại' },
                    ]}
                    value={choice ?? setup.benchmarkChoice}
                    onChange={onChoice}
                  />
                )}
              {setup.benchmarkChoice === 'retest' && plan.benchmark.status === 'reuse' && (
                <p className="m-0 text-subhead text-ink-2">
                  Lịch hiện tại không đủ chỗ cho test và hồi phục. App dùng lại mốc này.
                </p>
              )}
            </Card>
            <Card title="Lịch chạy mỗi tuần" aside={<SourceTag source="app" />}>
              <p className="m-0 text-subhead">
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
            {readiness && (
              <Card as="div" className="py-1">
                <details>
                  <summary className="min-h-11 cursor-pointer py-3 text-subhead font-semibold text-cobalt">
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
          </div>
        )}
      </div>
      <CrazyActions>
        <Button disabled={!preview || pending} onClick={onContinue}>
          {action}
        </Button>
      </CrazyActions>
    </>
  );
}
