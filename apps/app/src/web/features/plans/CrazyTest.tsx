import type { CrazyPreviewResponse } from '@run-planner/contracts';
import { Button, Card, HeroCard, SourceTag, StickyActionBar } from '@run-planner/ui';
import { compactKm, formatCrazyDuration, segmentTarget, shortDate } from './crazy-format';
import { formatPlanTime } from './format';

export function CrazyTest({
  preview,
  onContinue,
}: {
  preview: CrazyPreviewResponse;
  onContinue: () => void;
}) {
  const { plan, setup } = preview;
  const test = plan.benchmark.status === 'test_scheduled' ? plan.benchmark.test : null;
  const used = plan.benchmark.status === 'reuse' ? setup.benchmark : null;
  const workout =
    test &&
    plan.weeks
      .flatMap(({ workouts }) => workouts)
      .find(({ date, purpose }) => date === test.date && purpose === 'benchmark_test');
  const rules = setup.testRules;
  return (
    <>
      {test && (
        <>
          <Card
            title={`Vì sao là ${compactKm(test.distanceM)}K`}
            aside={<SourceTag source="rule" />}
          >
            <p className="m-0 text-sm leading-relaxed">
              Mốc mới phản ánh thể lực hiện tại. App xếp test cự ly ngắn hơn khi khối lượng trung
              bình dưới {rules.shortTestBelowKm} km/tuần.
            </p>
          </Card>
          {workout && (
            <Card title="Cách chạy" aside={<SourceTag source="app" />}>
              <p className="m-0 text-sm font-semibold">
                {formatCrazyDuration(
                  workout.durationS,
                  workout.segments.some(({ target }) => target.method === 'pace'),
                )}
              </p>
              <ol className="m-0 list-none divide-y divide-hairline p-0 text-sm">
                {workout.segments.map((segment, index) => (
                  <li className="py-3" key={index}>
                    <b>
                      {segment.zone === 'test'
                        ? 'Chạy hết sức'
                        : index === 0
                          ? 'Khởi động'
                          : 'Thả lỏng'}
                    </b>
                    <p className="m-0 text-ink-2">
                      {segment.distanceM !== null && `${compactKm(segment.distanceM)} km · `}
                      {segment.zone !== 'test' &&
                        `${formatCrazyDuration(segment.durationS, segment.target.method === 'pace')} · `}
                      {segmentTarget(segment)}
                    </p>
                  </li>
                ))}
              </ol>
            </Card>
          )}
          <Card title="Điều kiện và lưu ý" aside={<SourceTag source="rule" />}>
            <ul className="m-0 list-none divide-y divide-hairline p-0 text-sm">
              <li className="py-3">Ngủ đêm trước ít nhất {rules.minSleepHours} giờ</li>
              <li className="py-3">Cách buổi gym chân ít nhất {rules.legGymGapHours} giờ</li>
              <li className="py-3">
                Ưu tiên chạy lúc không quá {rules.maxTemperatureC}°C. Trên{' '}
                {rules.maxUsableTemperatureC}°C, app loại mốc.
              </li>
              <li className="py-3">Độ cao tích lũy dưới {rules.maxGainPer5kmM} m mỗi 5 km</li>
              <li className="py-3">GPS ổn định hoặc chạy trên đường có cự ly được chứng nhận</li>
            </ul>
            <p className="m-0 text-sm text-ink-2">
              Thiếu ngủ, gym chân quá gần hoặc chạy trong nóng có thể khiến app gắn cờ mốc.
            </p>
          </Card>
          <HeroCard label="Kết quả" value={<span className="text-2xl">Chờ kết quả test</span>}>
            <p className="m-0 text-sm text-on-cobalt">
              Buổi test đã được xếp lịch ngày {shortDate(test.date)}.
            </p>
          </HeroCard>
        </>
      )}
      {used && (
        <HeroCard
          label="Mốc thành tích"
          source={<SourceTag source="app" onCobalt />}
          value={formatPlanTime(Math.round(used.timeS))}
        >
          <p className="m-0 text-sm text-on-cobalt">
            {compactKm(used.distanceM)} km · {shortDate(used.date)}
          </p>
        </HeroCard>
      )}
      {!test && !used && (
        <Card title="Phương án test" aside={<SourceTag source="rule" />}>
          <p className="m-0 text-sm">
            {plan.advisory === 'CONSULT_DOCTOR'
              ? 'Hãy trao đổi với bác sĩ trước khi tập nặng.'
              : 'Lịch hiện tại không đủ chỗ cho test và hồi phục trước taper. App chỉ xếp chạy nhẹ theo nhịp tim hoặc cảm nhận gắng sức.'}
          </p>
        </Card>
      )}
      <StickyActionBar className="z-[1] -mx-5 mt-auto">
        <Button className="min-h-[52px]" fullWidth onClick={onContinue}>
          {used ? 'Tính mục tiêu' : 'Xem mục tiêu'}
        </Button>
      </StickyActionBar>
    </>
  );
}
