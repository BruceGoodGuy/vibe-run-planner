import type { GoalCondition, GoalStep, GoalTier } from '@run-planner/contracts';
import { Button, Card, SourceTag, formatNumberVi } from '@run-planner/ui';
import { CrazyActions } from './CrazyParts';
import { compactKm, raceDistances, type CrazyPlan } from './crazy-format';
import { formatPlanPace, formatPlanTime } from './format';

const tierLabel = { safe: 'An toàn', target: 'Mục tiêu', ambitious: 'Tham vọng' };

const stepLabel: Record<GoalStep['code'], string> = {
  CONVERSION_RIEGEL: 'Quy đổi thành tích theo Riegel',
  CONVERSION_MARATHON_MODEL: 'Quy đổi theo mô hình marathon',
  ENDURANCE_NOT_APPLIED: 'Không hiệu chỉnh sức bền',
  HEAT_NOT_APPLIED: 'Hiệu chỉnh nhiệt độ',
  HEAT_FORECAST: 'Hiệu chỉnh nhiệt độ ngày race',
  PROGRESS: 'Ước tính tiến bộ',
};

function stepDescription(step: GoalStep) {
  switch (step.code) {
    case 'CONVERSION_RIEGEL':
      return `Mốc ${compactKm(step.inputs.fromDistanceM)} km trong ${formatPlanTime(step.inputs.benchmarkTimeS)} · hệ số ${formatNumberVi(step.inputs.exponent, 2)}`;
    case 'CONVERSION_MARATHON_MODEL':
      return `Mốc ${compactKm(step.inputs.fromDistanceM)} km trong ${formatPlanTime(step.inputs.benchmarkTimeS)} · trung bình ${formatNumberVi(step.inputs.avgWeeklyKm, 1)} km/tuần trong 4 tuần, đổi sang dặm. Công thức nhận mốc 5K, 10K hoặc HM và giả định địa hình trung bình.`;
    case 'ENDURANCE_NOT_APPLIED':
      return 'Quy tắc app giữ nguyên thời gian quy đổi.';
    case 'HEAT_NOT_APPLIED':
      return step.inputs.forecastTemperatureC === null
        ? 'Chưa có dự báo nhiệt độ.'
        : 'Công thức giữ nguyên thời gian ở bước này.';
    case 'HEAT_FORECAST':
      return `Dự báo ${formatNumberVi(step.inputs.forecastTemperatureC, 1)}°C`;
    case 'PROGRESS':
      if (step.inputs.suppressionReason === 'PROGRESS_SUPPRESSED_TAPER_ONLY') {
        return 'Chỉ còn thời gian taper, app giữ nguyên thành tích dự kiến.';
      }
      if (step.inputs.suppressionReason === 'PROGRESS_SUPPRESSED_BENCHMARK_NOT_FRESH') {
        return 'Mốc có cờ thiếu ngủ hoặc gym chân, app giữ nguyên thành tích dự kiến.';
      }
      if (step.inputs.suppressionReason === 'PROGRESS_SUPPRESSED_EDITED_PLAN') {
        return 'Có bài nặng đã sửa nhẹ đi, app giữ nguyên thành tích dự kiến.';
      }
      return `Trần tiến bộ ${formatNumberVi(step.inputs.capFraction * 100, 2)}%`;
  }
}

function conditionText(condition: GoalCondition) {
  switch (condition.code) {
    case 'COMPLETE_KEY_SESSIONS':
      return 'Hoàn thành các buổi chính';
    case 'COMPLETE_LONG_RUN':
      return 'Hoàn thành buổi chạy dài';
    case 'HEALTHY_TAPER':
      return 'Khỏe mạnh trong taper';
    case 'RACE_TEMPERATURE_AT_MOST':
      return `Nhiệt độ race không quá ${formatNumberVi(condition.maxC, 1)}°C`;
  }
}

function GoalUnavailable({ plan }: { plan: CrazyPlan }) {
  const suggested = raceDistances.find(
    ({ value }) => Number(value) === plan.suggestedRaceDistanceM,
  );
  return (
    <Card
      title={
        plan.goalUnavailableReason === 'CRAZY_MARATHON_FINISH_ONLY'
          ? 'Về đích an toàn'
          : 'Mục tiêu thời gian'
      }
      aside={<SourceTag source="rule" />}
    >
      {plan.goalUnavailableReason === 'CRAZY_MARATHON_FINISH_ONLY' && (
        <p className="m-0 text-sm">
          Buổi chạy dài nhất còn dưới ngưỡng marathon.{' '}
          {suggested && `Cân nhắc ${suggested.label} làm cự ly đua.`}
        </p>
      )}
      {plan.goalUnavailableReason === 'MARATHON_BENCHMARK_DISTANCE' && (
        <p className="m-0 text-sm">Cần mốc ở cự ly dài hơn để tính mục tiêu thời gian marathon.</p>
      )}
      {plan.advisory === 'REGENERATE_AFTER_TEST' && (
        <p className="m-0 text-sm">
          {plan.benchmark.status === 'test_scheduled'
            ? 'Tạo lại plan sau khi có kết quả test.'
            : 'Tạo lại plan khi có mốc thành tích hợp lệ.'}
        </p>
      )}
      {plan.advisory === 'CONSULT_DOCTOR' && (
        <p className="m-0 text-sm">
          Hãy trao đổi với bác sĩ trước khi đặt mục tiêu thời gian hoặc tập nặng.
        </p>
      )}
      {!plan.advisory && !plan.goalUnavailableReason && (
        <p className="m-0 text-sm">Chưa có mốc hợp lệ để tính mục tiêu thời gian.</p>
      )}
    </Card>
  );
}

export function CrazyGoal({
  plan,
  tier,
  onTier,
  onContinue,
}: {
  plan: CrazyPlan;
  tier: GoalTier;
  onTier: (tier: GoalTier) => void;
  onContinue: () => void;
}) {
  const { goal } = plan;
  const level = goal?.levels.find((item) => item.tier === tier);
  return (
    <>
      {goal && level ? (
        <div className="crazy-columns">
          <div className="crazy-column">
            <section
              aria-label="Mục tiêu đang chọn"
              className="grid justify-items-center gap-1 rounded-[20px] bg-card p-5 text-center"
            >
              <SourceTag source="app" />
              <p className="m-0 text-[48px] leading-[56px] font-bold">
                {formatPlanTime(level.timeS)}
              </p>
              <p className="m-0 text-subhead text-ink-2">
                {formatPlanPace(level.paceSPerKm)} ·{' '}
                {tier === 'target'
                  ? 'mục tiêu đề xuất'
                  : tierLabel[tier].toLocaleLowerCase('vi-VN')}
              </p>
            </section>
            <fieldset className="m-0 min-w-0 border-0 p-0">
              <legend className="mb-3 px-1 text-title-3 font-semibold">Chọn mức</legend>
              <div className="divide-y divide-hairline overflow-hidden rounded-2xl bg-card">
                {goal.levels.map((item) => (
                  <label
                    key={item.tier}
                    className="relative flex min-h-14 cursor-pointer items-center gap-3 px-4 py-3 has-focus-visible:outline-3 has-focus-visible:outline-offset-[-3px] has-focus-visible:outline-cobalt"
                  >
                    <input
                      type="radio"
                      name="goal-tier"
                      value={item.tier}
                      checked={tier === item.tier}
                      onChange={() => onTier(item.tier)}
                      className="peer absolute inset-0 m-0 size-full cursor-pointer opacity-0"
                    />
                    <span
                      aria-hidden="true"
                      className="pointer-events-none grid size-6 shrink-0 place-items-center rounded-full border-2 border-input-border text-footnote font-bold text-on-tint peer-checked:border-cobalt peer-checked:bg-cobalt"
                    >
                      {tier === item.tier && '✓'}
                    </span>
                    <span className="pointer-events-none min-w-0 flex-1">
                      <span className="block text-headline font-semibold">
                        {tierLabel[item.tier]} · {formatPlanTime(item.timeS)} ·{' '}
                        {formatPlanPace(item.paceSPerKm)}
                      </span>
                      <span className="block text-footnote text-ink-2">
                        {item.conditions.map(conditionText).join(' · ')}
                      </span>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
          </div>
          <Card title="Cách tính" aside={<SourceTag source="formula" />}>
            <dl className="m-0 divide-y divide-hairline text-sm">
              {goal.steps.map((step) => (
                <div key={step.code} className="grid grid-cols-[1fr_auto] items-center gap-3 py-3">
                  <dt>
                    {stepLabel[step.code]}
                    <span className="block text-[13px] text-ink-2">{stepDescription(step)}</span>
                  </dt>
                  <dd className="m-0 font-bold">
                    {step.code.startsWith('CONVERSION')
                      ? formatPlanTime(step.deltaS)
                      : `${step.deltaS > 0 ? '+' : step.deltaS < 0 ? '−' : ''}${formatPlanTime(Math.abs(step.deltaS))}`}
                  </dd>
                </div>
              ))}
              <div className="flex justify-between gap-3 border-t-2 border-ink pt-3 font-bold">
                <dt>Mục tiêu đề xuất</dt>
                <dd className="m-0">{formatPlanTime(goal.targetTimeS)}</dd>
              </div>
            </dl>
            {goal.notes.includes('PROGRESS_RULE_PENDING') && (
              <p className="m-0 text-sm text-ink-2">
                App giữ nguyên thành tích dự kiến vì quy tắc tính tiến bộ cho khoảng thời gian này
                đang chờ chốt.
              </p>
            )}
          </Card>
        </div>
      ) : (
        <GoalUnavailable plan={plan} />
      )}
      <CrazyActions>
        <Button onClick={onContinue}>{goal ? 'Duyệt mục tiêu, xem plan' : 'Xem plan'}</Button>
      </CrazyActions>
    </>
  );
}
