import { PlanCheckDraftSchema, type PlanCheckDraft, type RuleCode } from '@run-planner/contracts';
import {
  Button,
  Card,
  HeroCard,
  SourceTag,
  StickyActionBar,
  StickyHeader,
  formatNumberVi,
} from '@run-planner/ui';
import { useEffect, useId, useState, type ReactNode } from 'react';
import { PLAN_DATA_PATH, withPlanAttempt } from '../../lib/plan-attempt';
import { RuleRow } from './RuleRow';
import { formatPlanKm } from './format';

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

function PlanCheckResult({ check }: { readonly check: PlanCheckDraft['check'] }) {
  const blockedReasonId = useId();
  const [approvalAttempted, setApprovalAttempted] = useState(false);
  const passed = check.results.filter(({ status }) => status === 'pass').length;
  const blocked = check.results.filter(
    ({ severity, status }) => severity === 'block' && status === 'fail',
  );
  const byCode = new Map(check.results.map((rule) => [rule.code, rule]));

  return (
    <>
      <HeroCard
        label="Kết quả"
        source={<SourceTag source="app" onCobalt className="rounded-full" />}
        value={
          <span className="flex flex-wrap items-baseline gap-2.5">
            <span className="text-[48px]">
              {passed}/{check.results.length}
            </span>
            <span className="text-base font-semibold tracking-normal">quy tắc đạt</span>
          </span>
        }
        className="p-[18px]"
      >
        <p className="m-0 text-sm leading-relaxed text-on-cobalt">
          Cùng dữ liệu đầu vào và phiên bản engine luôn cho cùng một plan.
        </p>
      </HeroCard>
      {groups.map(({ title, codes }) => (
        <Card key={title} title={title} className="gap-1">
          <ul role="list" className="m-0 p-0">
            {codes.map((code) => {
              // PlanCheckSchema đã kiểm DTO có đủ từng mã đúng một lần.
              const rule = byCode.get(code)!;
              return <RuleRow key={code} rule={rule} />;
            })}
          </ul>
        </Card>
      ))}
      <StickyActionBar className="z-[1] -mx-5 mt-auto">
        <div>
          <Button
            aria-disabled={!check.approvable || undefined}
            aria-describedby={check.approvable ? undefined : blockedReasonId}
            onClick={() => {
              if (check.approvable) setApprovalAttempted(true);
            }}
            fullWidth
            className="min-h-[52px] aria-disabled:cursor-not-allowed aria-disabled:bg-subtle aria-disabled:text-ink-2"
          >
            Duyệt plan
          </Button>
          {check.approvable && (
            <p
              role="status"
              aria-label="Lưu plan"
              className="m-0 text-center text-sm text-ink-2 [&:not(:empty)]:mt-2"
            >
              {approvalAttempted && 'Chưa lưu được plan ở bản này'}
            </p>
          )}
        </div>
        {!check.approvable && (
          <p id={blockedReasonId} className="m-0 text-center text-sm text-err">
            {formatNumberVi(blocked.length)} quy tắc Chặn không đạt (
            {blocked.map(({ code }) => code).join(', ')}).
          </p>
        )}
      </StickyActionBar>
    </>
  );
}

export function PlanCheckScreen({
  children,
  attemptId,
  backToData,
}: {
  children?: ReactNode;
  attemptId?: string;
  backToData?: () => void;
}) {
  const [state, setState] = useState<LoadingState>({ status: 'loading' });
  useEffect(() => {
    const request = new AbortController();
    void loadDraft(request.signal, attemptId).then((draft) => {
      if (!request.signal.aborted) setState(draft);
    });
    return () => request.abort();
  }, [attemptId]);

  return (
    <div className="mx-auto flex min-h-[100dvh] w-full max-w-[640px] flex-col">
      <StickyHeader
        backHref={backToData ? PLAN_DATA_PATH : '/plans'}
        backLabel={backToData ? 'Dữ liệu lập plan' : 'Plan'}
        onBackClick={
          backToData &&
          ((event) => {
            if (
              event.button !== 0 ||
              event.metaKey ||
              event.ctrlKey ||
              event.shiftKey ||
              event.altKey
            )
              return;
            event.preventDefault();
            backToData();
          })
        }
      />
      <main className="flex grow flex-col gap-4 px-5 pt-5">
        <div>
          {state.status === 'ready' && (
            <p className="m-0 text-sm text-ink-2 tabular-nums">
              Plan {formatPlanKm(state.draft.plan.distanceM)} ·{' '}
              {formatNumberVi(state.draft.plan.daysToRace)} ngày · engine v
              {state.draft.check.engineVersion}
            </p>
          )}
          <h1 className="m-0 mt-1 text-[30px] leading-tight font-bold tracking-tight uppercase">
            Kiểm tra plan
          </h1>
        </div>
        {children}
        {state.status === 'loading' && <p role="status">Đang kiểm tra plan…</p>}
        {state.status === 'failed' && (
          <Card as="div">
            <p role="alert" className="m-0 text-ink-2">
              {state.message}
            </p>
          </Card>
        )}
        {state.status === 'ready' && <PlanCheckResult check={state.draft.check} />}
      </main>
    </div>
  );
}
