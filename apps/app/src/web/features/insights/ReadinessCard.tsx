import type { TodayOverviewDto } from '@run-planner/contracts';
import { Button, Card, Pill, SourceTag } from '@run-planner/ui';
import { READINESS_RULES as R } from '@run-planner/domain';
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

/** Mức bằng chứng của từng dòng theo spec §5. */
type Evidence = 'research' | 'rule';
const EVIDENCE_TEXT: Record<Evidence, string> = {
  research: 'Nghiên cứu',
  rule: 'Quy tắc app, bằng chứng chưa thống nhất',
};

function reasons(r: Readiness): { text: string; evidence: Evidence }[] {
  const out: { text: string; evidence: Evidence }[] = [];
  out.push({
    evidence: 'research',
    text: r.hrv
      ? `HRV TB 7 đêm ${r.hrv.mean7Ms} ms, ${HRV_STATUS[r.hrv.status]} dải bình thường ${r.hrv.lowMs}–${r.hrv.highMs} ms của bạn.`
      : `HRV: cần ít nhất ${R.minShortDays} đêm trong ${R.shortDays} ngày và ${R.minHrvBaselineDays} đêm trong ${R.hrvBaselineDays} ngày trước để so.`,
  });
  if (r.restingHr)
    out.push({
      evidence: 'rule',
      text: `Tim nghỉ TB ${R.shortDays} ngày ${r.restingHr.mean7} bpm, nền ${R.restingBaselineDays} ngày ${r.restingHr.baseline} bpm${r.restingHr.flagged ? `: tăng từ ${R.restingRiseBpm} bpm trở lên` : ''}.`,
    });
  if (r.sleep)
    out.push({
      evidence: 'research',
      text: `Giấc ngủ TB ${R.shortDays} đêm ${formatSleep(r.sleep.mean7S)}${r.sleep.flagged ? `: dưới ${R.minSleepS / 3600} giờ` : ''}.`,
    });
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
        {reasons(readiness).map(({ text, evidence }) => (
          <li key={text}>
            {text} <span className="text-[13px] text-ink-2">({EVIDENCE_TEXT[evidence]})</span>
          </li>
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
