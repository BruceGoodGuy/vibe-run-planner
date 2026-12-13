import type { CrazyPreviewResponse } from '@run-planner/contracts';
import { Button, Card, IconClock, InfoNote, SourceTag } from '@run-planner/ui';
import { CrazyActions } from './CrazyParts';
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
        <div className="crazy-columns">
          <div className="crazy-column">
            <InfoNote title="Chờ kết quả test" icon={<IconClock size={18} />}>
              Buổi test đã được xếp lịch ngày {shortDate(test.date)}.
            </InfoNote>
            {workout && (
              <Card title="Cách chạy" aside={<SourceTag source="app" />}>
                <p className="m-0 text-title-2 font-bold">
                  {formatCrazyDuration(
                    workout.durationS,
                    workout.segments.some(({ target }) => target.method === 'pace'),
                  )}
                </p>
                <ol className="plan-workout-segments" role="list">
                  {workout.segments.map((segment, index) => (
                    <li key={index}>
                      <span
                        aria-hidden="true"
                        className={segment.zone === 'test' ? 'bg-quality' : 'bg-easy'}
                      />
                      <div>
                        <strong>
                          {segment.zone === 'test'
                            ? 'Chạy hết sức'
                            : index === 0
                              ? 'Khởi động'
                              : 'Thả lỏng'}
                        </strong>
                        <p>
                          {segment.distanceM !== null && `${compactKm(segment.distanceM)} km · `}
                          {segment.zone !== 'test' &&
                            `${formatCrazyDuration(segment.durationS, segment.target.method === 'pace')} · `}
                          {segmentTarget(segment)}
                        </p>
                      </div>
                    </li>
                  ))}
                </ol>
              </Card>
            )}
          </div>
          <div className="crazy-column">
            <Card
              title={`Vì sao là ${compactKm(test.distanceM)}K`}
              aside={<SourceTag source="rule" />}
            >
              <p className="m-0 text-subhead">
                Mốc mới phản ánh thể lực hiện tại. App xếp test cự ly ngắn hơn khi khối lượng trung
                bình dưới {rules.shortTestBelowKm} km/tuần.
              </p>
            </Card>
            <Card title="Điều kiện và lưu ý" aside={<SourceTag source="rule" />}>
              <ul className="m-0 list-none divide-y divide-hairline p-0 text-subhead">
                <li className="py-3">Ngủ đêm trước ít nhất {rules.minSleepHours} giờ</li>
                <li className="py-3">Cách buổi gym chân ít nhất {rules.legGymGapHours} giờ</li>
                <li className="py-3">
                  Ưu tiên chạy lúc không quá {rules.maxTemperatureC}°C. Trên{' '}
                  {rules.maxUsableTemperatureC}°C, app loại mốc.
                </li>
                <li className="py-3">Độ cao tích lũy dưới {rules.maxGainPer5kmM} m mỗi 5 km</li>
                <li className="py-3">GPS ổn định hoặc chạy trên đường có cự ly được chứng nhận</li>
              </ul>
              <p className="m-0 text-footnote text-ink-2">
                Thiếu ngủ, gym chân quá gần hoặc chạy trong nóng có thể khiến app gắn cờ mốc.
              </p>
            </Card>
          </div>
        </div>
      )}
      {used && (
        <section
          aria-label="Mốc thành tích"
          className="grid justify-items-center gap-1 rounded-[20px] bg-card p-5 text-center"
        >
          <SourceTag source="app" />
          <p className="m-0 text-[48px] leading-[56px] font-bold">
            {formatPlanTime(Math.round(used.timeS))}
          </p>
          <p className="m-0 text-subhead text-ink-2">
            {compactKm(used.distanceM)} km · {shortDate(used.date)}
          </p>
        </section>
      )}
      {!test && !used && (
        <Card title="Phương án test" aside={<SourceTag source="rule" />}>
          <p className="m-0 text-subhead">
            {plan.advisory === 'CONSULT_DOCTOR'
              ? 'Hãy trao đổi với bác sĩ trước khi tập nặng.'
              : 'Lịch hiện tại không đủ chỗ cho test và hồi phục trước taper. App chỉ xếp chạy nhẹ theo nhịp tim hoặc cảm nhận gắng sức.'}
          </p>
        </Card>
      )}
      <CrazyActions>
        <Button onClick={onContinue}>{used ? 'Tính mục tiêu' : 'Xem mục tiêu'}</Button>
      </CrazyActions>
    </>
  );
}
