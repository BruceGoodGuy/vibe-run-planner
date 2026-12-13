import { PlanCheckDraftSchema, type PlanCheckDraft, type RuleCode } from '@run-planner/contracts';
import {
  Button,
  Card,
  IconShield,
  InfoNote,
  ListGroup,
  Pill,
  SourceTag,
  StickyActionBar,
  formatNumberVi,
} from '@run-planner/ui';
import { useEffect, useId, useState, type ReactNode } from 'react';
import { PLAN_DATA_PATH, withPlanAttempt } from '../../lib/plan-attempt';
import { RuleRow } from './RuleRow';
import { formatPlanKm } from './format';
import { PlanLayout } from './PlanLayout';

export const PLAN_CHECK_PATH = '/plans/check';

const groups: readonly { title: string; codes: readonly RuleCode[] }[] = [
  { title: 'Dữ liệu và mốc', codes: ['V01', 'V02', 'V11', 'V13'] },
  { title: 'Tải tập', codes: ['V03', 'V04', 'V05', 'V06', 'V07', 'V14', 'V15'] },
  { title: 'Lịch và ngày đua', codes: ['V08', 'V09', 'V10', 'V12'] },
];

type LoadingState =
  | { readonly status: 'loading' }
  | { readonly status: 'failed'; readonly message: string }
  | { readonly status: 'ready'; readonly draft: PlanCheckDraft };

async function loadDraft(signal: AbortSignal, attemptId?: string): Promise<LoadingState> {
  try {
    const response = await fetch(withPlanAttempt('/api/plan-check/draft', attemptId), {
      signal,
      credentials: 'same-origin',
    });
    if (response.status === 409) {
      return {
        status: 'failed',
        message: 'Chưa có bản nháp để kiểm tra. Hãy bổ sung dữ liệu lập plan.',
      };
    }
    if (response.status === 401) {
      return { status: 'failed', message: 'Phiên đã hết hạn. Hãy đăng nhập lại.' };
    }
    if (response.ok) {
      const parsed = PlanCheckDraftSchema.safeParse(await response.json());
      if (parsed.success) return { status: 'ready', draft: parsed.data };
    }
  } catch {
    // Gồm lỗi kết nối hoặc phản hồi không đọc được.
  }
  return { status: 'failed', message: 'Chưa tải được kết quả kiểm tra. Hãy thử lại sau.' };
}

export function PlanCheckResult({
  check,
  onContinue,
  notices,
  context,
  showAiNote,
}: {
  readonly check: PlanCheckDraft['check'];
  readonly onContinue?: () => void;
  readonly notices?: ReactNode;
  readonly context?: ReactNode;
  readonly showAiNote?: boolean;
}) {
  const blockedReasonId = useId();
  const passed = check.results.filter(({ status }) => status === 'pass').length;
  const blocked = check.results.filter(
    ({ severity, status }) => severity === 'block' && status === 'fail',
  );
  const byCode = new Map(check.results.map((rule) => [rule.code, rule]));
  const total = check.results.length;
  const allPassed = passed === total;
  const tone = allPassed
    ? 'bg-good-bg text-good'
    : check.approvable
      ? 'bg-warn-bg text-warn'
      : 'bg-err-bg text-err';

  return (
    <>
      <Card as="div" className="plan-check-hero">
        <span className={`mx-auto grid size-16 place-items-center rounded-full ${tone}`}>
          <IconShield size={32} />
        </span>
        <h2 className="m-0 text-[22px] leading-7 font-semibold">
          Plan đạt{' '}
          {allPassed ? (
            `cả ${formatNumberVi(total)}`
          ) : (
            <span>
              {passed}/{total}
            </span>
          )}{' '}
          quy tắc an toàn
        </h2>
        <p className="m-0 text-[15px] leading-5 text-ink-2">
          Cùng dữ liệu đầu vào và phiên bản engine luôn cho cùng một plan.
        </p>
        {context && (
          <p className="m-0 text-[13px] leading-[18px] text-ink-2 min-[900px]:hidden">{context}</p>
        )}
        <div className="flex flex-wrap items-center justify-center gap-2">
          <SourceTag source="app" />
          <Pill>Engine v{check.engineVersion}</Pill>
          {allPassed && (
            <Pill>
              {passed}/{total}
            </Pill>
          )}
        </div>
      </Card>
      {showAiNote && (
        <div className="plan-check-note">
          <InfoNote title="AI chỉ viết nhận xét">
            Bài tập và số km do công thức tính. AI không tự xếp bài.
          </InfoNote>
        </div>
      )}
      {notices}
      {groups.map(({ title, codes }) => (
        <section
          key={title}
          aria-labelledby={`${blockedReasonId}-${codes[0]}`}
          className="plan-check-group"
        >
          <h2
            id={`${blockedReasonId}-${codes[0]}`}
            className="m-0 text-[19px] leading-6 font-semibold"
          >
            {title}
          </h2>
          <ListGroup>
            {codes.map((code) => {
              // PlanCheckSchema đã kiểm DTO có đủ từng mã đúng một lần.
              const rule = byCode.get(code)!;
              return <RuleRow key={code} rule={rule} grouped />;
            })}
          </ListGroup>
        </section>
      ))}
      {onContinue && (
        <StickyActionBar className="z-[1] -mx-4 mt-auto min-[900px]:-mx-10">
          <div>
            <Button
              aria-disabled={!check.approvable || undefined}
              aria-describedby={check.approvable ? undefined : blockedReasonId}
              onClick={() => {
                if (check.approvable) onContinue();
              }}
              fullWidth
              className="min-h-[52px] aria-disabled:cursor-not-allowed aria-disabled:bg-subtle aria-disabled:text-ink-2"
            >
              Tạo bản nháp
            </Button>
          </div>
          {!check.approvable && (
            <p id={blockedReasonId} className="m-0 text-center text-sm text-err">
              {formatNumberVi(blocked.length)} quy tắc Chặn không đạt (
              {blocked.map(({ code }) => code).join(', ')}).
            </p>
          )}
        </StickyActionBar>
      )}
    </>
  );
}

export function PlanCheckScreen({
  children,
  attemptId,
  backToData,
  onContinue,
}: {
  children?: ReactNode;
  attemptId?: string;
  backToData?: () => void;
  onContinue: () => void;
}) {
  const [state, setState] = useState<LoadingState>({ status: 'loading' });
  useEffect(() => {
    const request = new AbortController();
    void loadDraft(request.signal, attemptId).then((draft) => {
      if (!request.signal.aborted) setState(draft);
    });
    return () => request.abort();
  }, [attemptId]);

  const context = state.status === 'ready' && (
    <>
      Plan {formatPlanKm(state.draft.plan.distanceM)} ·{' '}
      {formatNumberVi(state.draft.plan.daysToRace)} ngày
    </>
  );

  return (
    <PlanLayout
      title="Kiểm tra plan"
      back={{
        href: backToData ? PLAN_DATA_PATH : '/plans',
        label: backToData ? 'Dữ liệu lập plan' : 'Plan',
      }}
      onLink={(event) => {
        if (!backToData) return;
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
          return;
        event.preventDefault();
        backToData();
      }}
      context={context}
    >
      {children}
      {state.status === 'loading' && <p role="status">Đang kiểm tra plan…</p>}
      {state.status === 'failed' && (
        <Card as="div">
          <p role="alert" className="m-0 text-ink-2">
            {state.message}
          </p>
        </Card>
      )}
      {state.status === 'ready' && (
        <PlanCheckResult
          check={state.draft.check}
          onContinue={onContinue}
          context={context}
          showAiNote
        />
      )}
    </PlanLayout>
  );
}
