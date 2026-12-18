import type { TodayOverviewDto } from '@run-planner/contracts';
import { Button, Card, Pill, SourceTag } from '@run-planner/ui';
import { useState, type MouseEventHandler } from 'react';
import { PROPOSALS_PATH, proposeFromReadiness } from '../proposals';
import { formatSleep } from './insights-format';

type Readiness = TodayOverviewDto['readiness'];

const LEVEL = {
  low: { text: 'Thấp', tone: 'warn' },
  moderate: { text: 'Vừa', tone: 'neutral' },
  high: { text: 'Cao', tone: 'good' },
} as const;

const HRV_STATUS = { low: 'thấp hơn', normal: 'trong', high: 'cao hơn' } as const;

function reasons(r: Readiness): string[] {
  const out: string[] = [];
  if (r.hrv)
    out.push(
      `HRV TB 7 đêm ${r.hrv.mean7Ms} ms, ${HRV_STATUS[r.hrv.status]} dải bình thường ${r.hrv.lowMs}–${r.hrv.highMs} ms của bạn.`,
    );
  else out.push('HRV: cần ít nhất 4 đêm trong 7 ngày và 14 đêm trong 60 ngày trước để so.');
  if (r.restingHr)
    out.push(
      `Tim nghỉ TB 7 ngày ${r.restingHr.mean7} bpm, nền 28 ngày ${r.restingHr.baseline} bpm${r.restingHr.flagged ? ': tăng từ 5 bpm trở lên' : ''}.`,
    );
  if (r.sleep)
    out.push(
      `Giấc ngủ TB 7 đêm ${formatSleep(r.sleep.mean7S)}${r.sleep.flagged ? ': dưới 7 giờ' : ''}.`,
    );
  return out;
}

/**
 * Mức sẵn sàng (T65, spec §5): mức Thấp/Vừa/Cao theo quy tắc, kèm từng lý do. HRV thấp và có bài
 * nặng hôm nay hoặc ngày mai thì cho tạo đề xuất đổi bài; đề xuất chỉ áp dụng khi được duyệt.
 */
export function ReadinessCard({
  readiness,
  onLink,
}: {
  readiness: Readiness;
  onLink: MouseEventHandler<HTMLAnchorElement>;
}) {
  const [state, setState] = useState<'idle' | 'busy' | 'sent'>('idle');
  const [error, setError] = useState<string | null>(null);
  const level = readiness.level && LEVEL[readiness.level];

  async function propose() {
    setState('busy');
    setError(null);
    const result = await proposeFromReadiness();
    if ('error' in result) {
      setError(result.error);
      setState('idle');
    } else setState('sent');
  }

  return (
    <Card
      title="Mức sẵn sàng"
      aside={
        <span className="flex gap-1">
          <SourceTag source="garmin" />
          <SourceTag source="rule" />
        </span>
      }
    >
      {level ? (
        <Pill tone={level.tone}>{level.text}</Pill>
      ) : (
        <p className="m-0 text-base text-ink-2">Chưa đủ dữ liệu để xếp mức.</p>
      )}
      <ul className="m-0 grid list-none gap-1 p-0 text-base">
        {reasons(readiness).map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      {readiness.canPropose &&
        (state === 'sent' ? (
          <>
            <p className="m-0 text-base" role="status">
              Đã gửi đề xuất vào hộp thư. Plan chỉ đổi khi bạn duyệt.
            </p>
            <Button href={PROPOSALS_PATH} variant="secondary" onClick={onLink}>
              Mở hộp thư đề xuất
            </Button>
          </>
        ) : (
          <Button variant="secondary" disabled={state === 'busy'} onClick={() => void propose()}>
            Đề xuất đổi bài nặng sắp tới thành chạy nhẹ
          </Button>
        ))}
      {error && (
        <p role="alert" className="m-0 text-base text-warn">
          {error}
        </p>
      )}
      <p className="m-0 text-[13px] text-ink-2">
        Mức do quy tắc app xếp từ HRV, nhịp tim nghỉ và giấc ngủ so với chính bạn, không phải điểm
        tổng hợp hay chẩn đoán.
      </p>
    </Card>
  );
}
