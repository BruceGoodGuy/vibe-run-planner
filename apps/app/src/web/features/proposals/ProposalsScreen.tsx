import type { Proposal, Proposals } from '@run-planner/contracts';
import { Button, Card, InfoNote, Pill, SourceTag, Spinner } from '@run-planner/ui';
import { useEffect, useState } from 'react';
import { PROPOSALS_EVENT, proposalsApi } from './api';
import { dayText, proposalReason, proposalTitle, STATUS_TEXT, workoutText } from './proposal-text';

/**
 * Hộp thư đề xuất (T28, MAiReview). Mọi thay đổi plan là đề xuất: duyệt mới áp dụng, và đề xuất
 * không qua bộ kiểm tra plan (spec §7) thì không có nút Duyệt.
 */
export function ProposalsScreen() {
  const [data, setData] = useState<Proposals>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState<string>();
  const [status, setStatus] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    void proposalsApi.list(controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      if (result.data) setData(result.data);
      else setError(result.error);
    });
    return () => controller.abort();
  }, []);

  async function decide(proposal: Proposal, action: 'approve' | 'reject') {
    setBusy(proposal.id);
    setError(undefined);
    const result = await proposalsApi.decide(proposal.id, action);
    setBusy(undefined);
    if (result.error !== undefined) return setError(result.error);
    setData(result.data);
    setStatus(action === 'approve' ? 'Đã duyệt và áp dụng vào plan.' : 'Đã từ chối đề xuất.');
    window.dispatchEvent(new Event(PROPOSALS_EVENT));
  }

  return (
    <main className="mx-auto box-border flex w-full max-w-[430px] flex-col gap-4 px-4 pt-6 pb-6 min-[900px]:max-w-[720px]">
      <div>
        <p className="m-0 text-subhead text-ink-2">
          Không thay đổi nào được áp dụng khi chưa duyệt
        </p>
        <h1 className="m-0 mt-1 text-large-title font-bold">Đề xuất</h1>
      </div>
      <p role="status" className="sr-only">
        {status}
      </p>
      {error && (
        <InfoNote tone="warn" title="Chưa xử lý được">
          {error}
        </InfoNote>
      )}
      {!data ? (
        !error && (
          <div role="status" className="flex items-center gap-2 text-ink-2">
            <Spinner /> Đang tải đề xuất…
          </div>
        )
      ) : (
        <>
          <section aria-labelledby="pending-heading" className="flex flex-col gap-3">
            <h2
              id="pending-heading"
              className="m-0 text-footnote font-bold tracking-[0.06em] text-ink-2 uppercase"
            >
              Chờ duyệt · {data.pending.length}
            </h2>
            {data.pending.length === 0 ? (
              <Card as="div">
                <p className="m-0 text-body text-ink-2">Không có đề xuất nào chờ duyệt.</p>
              </Card>
            ) : (
              data.pending.map((proposal) => (
                <PendingCard
                  key={proposal.id}
                  proposal={proposal}
                  busy={busy === proposal.id}
                  onDecide={(action) => void decide(proposal, action)}
                />
              ))
            )}
          </section>
          {data.decided.length > 0 && (
            <Card title="Đã xử lý">
              <ul role="list" className="m-0 flex list-none flex-col p-0">
                {data.decided.map((proposal) => (
                  <li
                    key={proposal.id}
                    className="flex items-start justify-between gap-3 border-t border-hairline py-3 first:border-t-0"
                  >
                    <div>
                      <p className="m-0 text-body">{proposalTitle(proposal)}</p>
                      <p className="m-0 text-footnote text-ink-2">
                        {proposal.decidedAt && dayText(proposal.decidedAt.slice(0, 10))}
                      </p>
                    </div>
                    <span
                      className={
                        proposal.status === 'rejected'
                          ? 'text-footnote font-semibold text-ink-2'
                          : 'text-footnote font-semibold text-good'
                      }
                    >
                      {STATUS_TEXT[proposal.status]}
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </>
      )}
    </main>
  );
}

function PendingCard({
  proposal,
  busy,
  onDecide,
}: {
  readonly proposal: Proposal;
  readonly busy: boolean;
  readonly onDecide: (action: 'approve' | 'reject') => void;
}) {
  const title = proposalTitle(proposal);
  return (
    <Card as="article" aria-label={title} tone={proposal.approvable ? 'default' : 'warn'}>
      <div className="flex flex-wrap items-center gap-2">
        <SourceTag source={proposal.source === 'ai' ? 'ai' : 'rule'} />
        {proposal.approvable ? (
          <Pill tone="good">Qua kiểm tra plan</Pill>
        ) : (
          <Pill tone="warn">Không qua kiểm tra plan</Pill>
        )}
      </div>
      <h3 className="m-0 text-headline font-semibold">{title}</h3>
      {proposalReason(proposal) && (
        <p className="m-0 text-subhead text-ink-2">{proposalReason(proposal)}</p>
      )}
      {proposal.before && proposal.after && (
        <dl className="m-0 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-subhead">
          <dt className="text-ink-2">Trước</dt>
          <dd className="m-0">{workoutText(proposal.before)}</dd>
          <dt className="text-ink-2">Sau</dt>
          <dd className="m-0 font-semibold">{workoutText(proposal.after)}</dd>
        </dl>
      )}
      {!proposal.approvable && (
        <p className="m-0 text-subhead">
          {proposal.failedRules.length > 0 ? `Không đạt: ${proposal.failedRules.join(', ')}. ` : ''}
          App không cho duyệt đề xuất này; bạn có thể từ chối.
        </p>
      )}
      <div className="flex gap-2.5">
        {proposal.approvable && (
          <Button fullWidth disabled={busy} onClick={() => onDecide('approve')}>
            Duyệt
          </Button>
        )}
        <Button variant="secondary" fullWidth disabled={busy} onClick={() => onDecide('reject')}>
          Từ chối
        </Button>
      </div>
    </Card>
  );
}
