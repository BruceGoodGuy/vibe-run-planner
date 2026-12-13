import type { RuleResult } from '@run-planner/contracts';
import { Pill, type PillTone } from '@run-planner/ui';
import { evidenceText, ruleText } from './rule-text';

const statusText = { pass: 'Đạt', fail: 'Không đạt', not_applicable: 'Không áp dụng' } as const;
const evidenceTone: Record<RuleResult['evidence'], PillTone> = {
  app_rule: 'neutral',
  research: 'cobalt',
  debated: 'warn',
};

function StatusIcon({ status, severity }: Pick<RuleResult, 'status' | 'severity'>) {
  const tone =
    status === 'pass'
      ? 'bg-good-bg text-good'
      : status === 'not_applicable'
        ? 'bg-subtle text-ink-2'
        : severity === 'block'
          ? 'bg-err-bg text-err'
          : 'bg-warn-bg text-warn';
  const stroke = { pass: 'M5 12l5 5 9-10', fail: 'M12 5v8m0 5h.01', not_applicable: 'M6 12h12' };
  return (
    <span
      role="img"
      aria-label={statusText[status]}
      className={`grid size-7 shrink-0 place-items-center rounded-full ${tone}`}
    >
      <svg
        width="15"
        height="15"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d={stroke[status]} />
      </svg>
    </span>
  );
}

export function RuleRow({
  rule,
  grouped,
}: {
  readonly rule: RuleResult;
  readonly grouped?: boolean;
}) {
  const { title, actual, threshold, sources, violations } = ruleText(rule);
  return (
    <li
      className={
        grouped
          ? 'plan-rule-row'
          : 'flex items-start gap-3 border-b border-hairline py-3 last:border-b-0'
      }
    >
      <StatusIcon status={rule.status} severity={rule.severity} />
      <div className={grouped ? 'plan-rule-copy' : 'min-w-0 grow'}>
        <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
          <h3 className="m-0 text-sm font-bold">{title}</h3>
          {(!grouped || rule.status !== 'pass') && (
            <span
              aria-hidden="true"
              className={`text-xs font-semibold ${rule.status === 'fail' ? (rule.severity === 'block' ? 'text-err' : 'text-warn') : 'text-ink-2'}`}
            >
              {statusText[rule.status]}
            </span>
          )}
        </div>
        <p className="mt-1 text-[13px] tabular-nums">
          {actual}
          {threshold && <span className="text-ink-2"> · Ngưỡng {threshold}</span>}
        </p>
        {violations.length > 0 && (
          <ul className="mt-1 list-disc space-y-1 pl-4 text-[13px] tabular-nums">
            {violations.map((violation, index) => (
              <li key={index}>{violation}</li>
            ))}
          </ul>
        )}
        {sources.length > 0 && <p className="mt-1 text-[13px] text-ink-2">{sources.join(' · ')}</p>}
        {!grouped && <Pill tone={evidenceTone[rule.evidence]}>{evidenceText[rule.evidence]}</Pill>}
        {rule.status === 'fail' && (
          <Pill tone={rule.severity === 'block' ? 'err' : 'warn'}>
            {rule.severity === 'block' ? 'Chặn' : 'Cảnh báo'}
          </Pill>
        )}
      </div>
      {grouped && <Pill tone={evidenceTone[rule.evidence]}>{evidenceText[rule.evidence]}</Pill>}
    </li>
  );
}
