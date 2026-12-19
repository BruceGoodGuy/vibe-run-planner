import type { TodayOverviewDto } from '@run-planner/contracts';
import { Button, Card, IconAlert, IconCheck, IconInfo, Pill, SourceTag } from '@run-planner/ui';
import { READINESS_RULES as R, readinessAdvice, type TodayLoad } from '@run-planner/domain';
import { useState, type MouseEventHandler } from 'react';
import { PROPOSALS_PATH, proposeFromReadiness } from '../proposals';
import { formatSleep } from './insights-format';
import { ACTION_TEXT, IMPACT_TEXT } from './readiness-advice-text';

type Readiness = TodayOverviewDto['readiness'];

const LEVEL = {
  low: { text: 'Thấp', tone: 'warn', step: 1, fill: 'bg-warn' },
  moderate: { text: 'Vừa', tone: 'neutral', step: 2, fill: 'bg-cobalt' },
  high: { text: 'Cao', tone: 'good', step: 3, fill: 'bg-good' },
} as const;

/** Trạng thái của từng dòng lý do: đạt, cần để ý, hay chưa đủ dữ liệu. */
type RowStatus = 'ok' | 'flag' | 'missing';
const ROW_ICON = {
  ok: { Icon: IconCheck, className: 'text-good', label: 'Đạt' },
  flag: { Icon: IconAlert, className: 'text-warn', label: 'Cần để ý' },
  missing: { Icon: IconInfo, className: 'text-ink-2', label: 'Chưa đủ dữ liệu' },
} as const;

const HRV_STATUS = { low: 'thấp hơn', normal: 'trong', high: 'cao hơn' } as const;

/** Mức bằng chứng của từng dòng theo spec §5. */
type Evidence = 'research' | 'rule';
const EVIDENCE_TEXT: Record<Evidence, string> = {
  research: 'Nghiên cứu',
  rule: 'Quy tắc app, bằng chứng chưa thống nhất',
};

function reasons(r: Readiness): { text: string; evidence: Evidence; status: RowStatus }[] {
  const out: { text: string; evidence: Evidence; status: RowStatus }[] = [];
  out.push({
    evidence: 'research',
    status: r.hrv ? (r.hrv.status === 'low' ? 'flag' : 'ok') : 'missing',
    text: r.hrv
      ? `HRV TB 7 đêm ${r.hrv.mean7Ms} ms, ${HRV_STATUS[r.hrv.status]} dải bình thường ${r.hrv.lowMs}–${r.hrv.highMs} ms của bạn.`
      : `HRV: cần ít nhất ${R.minShortDays} đêm trong ${R.shortDays} ngày và ${R.minHrvBaselineDays} đêm trong ${R.hrvBaselineDays} ngày trước để so.`,
  });
  if (r.restingHr)
    out.push({
      evidence: 'rule',
      status: r.restingHr.flagged ? 'flag' : 'ok',
      text: `Tim nghỉ TB ${R.shortDays} ngày ${r.restingHr.mean7} bpm, nền ${R.restingBaselineDays} ngày ${r.restingHr.baseline} bpm${r.restingHr.flagged ? `: tăng từ ${R.restingRiseBpm} bpm trở lên` : ''}.`,
    });
  if (r.sleep)
    out.push({
      evidence: 'research',
      status: r.sleep.flagged ? 'flag' : 'ok',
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
  today,
  onLink,
}: {
  readiness: Readiness;
  /** Bài hôm nay theo plan đang áp dụng, để chọn lời khuyên (T77). */
  today: TodayLoad;
  onLink: MouseEventHandler<HTMLAnchorElement>;
}) {
  const advice = readinessAdvice(readiness, today);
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
        <div className="flex items-center gap-3">
          <Pill tone={level.tone}>{level.text}</Pill>
          <div className="grid flex-1 grid-cols-3 gap-1" aria-hidden="true">
            {[1, 2, 3].map((step) => (
              <span
                key={step}
                className={`h-2 rounded-full ${step <= level.step ? level.fill : 'bg-track'}`}
              />
            ))}
          </div>
        </div>
      ) : (
        <p className="m-0 text-base text-ink-2">Chưa đủ dữ liệu để xếp mức.</p>
      )}
      <p className="m-0 text-base font-semibold">
        {ACTION_TEXT[advice.action]}
        {advice.action === 'swap_hard_for_easy' && readiness.canPropose
          ? ' Bấm tạo đề xuất bên dưới.'
          : ''}
      </p>
      {advice.impacts.length > 0 && (
        <section aria-label="Ảnh hưởng tới bạn" className="grid gap-1">
          <h3 className="m-0 text-subhead font-semibold">Ảnh hưởng tới bạn</h3>
          <ul className="m-0 grid list-disc gap-1 pl-5 text-base">
            {advice.impacts.map((impact) => (
              <li key={impact}>
                {IMPACT_TEXT[impact].text}{' '}
                <span className="text-[13px] text-ink-2">({IMPACT_TEXT[impact].evidence})</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <ul className="m-0 grid list-none gap-2 p-0 text-base">
        {reasons(readiness).map(({ text, evidence, status }) => {
          const { Icon, className, label } = ROW_ICON[status];
          return (
            <li key={text} className="flex items-start gap-2">
              <span className={`mt-0.5 shrink-0 ${className}`}>
                <Icon size={18} />
                <span className="sr-only">{label}: </span>
              </span>
              <span>
                {text} <span className="text-[13px] text-ink-2">({EVIDENCE_TEXT[evidence]})</span>
              </span>
            </li>
          );
        })}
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
      <details className="text-[13px] text-ink-2">
        <summary className="min-h-11 cursor-pointer py-3 font-semibold text-cobalt">
          Mức này tính thế nào
        </summary>
        <p className="m-0">
          Mức do quy tắc app xếp từ HRV, nhịp tim nghỉ và giấc ngủ so với chính bạn, không phải điểm
          tổng hợp hay chẩn đoán. Lời khuyên là chữ cố định theo mức và bài hôm nay, không tự đổi
          plan: muốn đổi bài thì tạo đề xuất và duyệt.
        </p>
      </details>
    </Card>
  );
}
