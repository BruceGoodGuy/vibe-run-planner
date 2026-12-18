import type { AiReview } from '@run-planner/contracts';
import { Button, Card, InfoNote, Pill, SourceTag, Spinner } from '@run-planner/ui';
import { useEffect, useState } from 'react';
import { aiReviewApi } from './api';
import { evidenceText, rejectText } from './ai-review-text';

function timeText(iso: string): string {
  return new Intl.DateTimeFormat('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(new Date(iso));
}

/**
 * Nhận xét AI của một buổi chạy (T23, màn MWorkout). Chỉ câu đã qua kiểm chứng được hiện như nhận
 * xét; câu bị loại hiện riêng kèm lý do để người chạy biết app đã chặn gì.
 */
export function AiReviewCard({ activityId }: { readonly activityId: string }) {
  const [review, setReview] = useState<AiReview>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    void aiReviewApi.read(activityId, controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      if (result.data) setReview(result.data);
      else setError(result.error);
    });
    return () => controller.abort();
  }, [activityId]);

  async function generate() {
    setBusy(true);
    setError(undefined);
    const result = await aiReviewApi.generate(activityId);
    setBusy(false);
    if (result.data) setReview(result.data);
    else setError(result.error);
  }

  const header = (badge?: string) => (
    <div className="flex items-center justify-between gap-2">
      <div className="flex items-center gap-2">
        <h2 className="m-0 text-headline font-semibold">Nhận xét</h2>
        <SourceTag source="ai" />
      </div>
      {badge && <Pill tone="good">{badge}</Pill>}
    </div>
  );

  if (!review)
    return (
      <Card as="section" aria-label="Nhận xét AI">
        {header()}
        {error ? (
          <p className="m-0 text-body text-ink-2">{error}</p>
        ) : (
          <Spinner label="Đang tải nhận xét" />
        )}
      </Card>
    );

  const write = (label: string) =>
    review.status !== 'ready' && !review.configured ? null : (
      <Button variant="secondary" fullWidth disabled={busy} onClick={() => void generate()}>
        {busy ? 'AI đang viết…' : label}
      </Button>
    );

  if (review.status !== 'ready')
    return (
      <Card as="section" aria-label="Nhận xét AI">
        {header()}
        {!review.configured ? (
          <p className="m-0 text-body text-ink-2">
            Nhận xét AI chưa bật: máy chủ chưa có key AI. Mọi số liệu vẫn do app tính.
          </p>
        ) : review.status === 'failed' ? (
          <p className="m-0 text-body text-ink-2">
            Lần trước AI không trả lời được hoặc trả sai dạng, nên app không hiện câu nào.
          </p>
        ) : (
          <p className="m-0 text-body text-ink-2">
            AI viết vài nhận xét từ số liệu app đã tính. App so lại từng con số trước khi hiện.
          </p>
        )}
        {error && (
          <p className="m-0 text-body text-err" role="alert">
            {error}
          </p>
        )}
        {write(review.status === 'failed' ? 'Thử lại' : 'Viết nhận xét AI')}
      </Card>
    );

  const shown = review.claims.filter((claim) => claim.shown);
  const rejected = review.claims.filter((claim) => !claim.shown);
  return (
    <Card as="section" aria-label="Nhận xét AI">
      {header(`${shown.length}/${review.claims.length} đã đối chiếu`)}
      {shown.length === 0 ? (
        <p className="m-0 text-body text-ink-2">Không câu nào qua kiểm chứng.</p>
      ) : (
        <ol className="m-0 flex list-none flex-col p-0">
          {shown.map((claim, index) => (
            <li
              key={`${index}-${claim.text}`}
              className="grid grid-cols-[28px_minmax(0,1fr)] gap-2.5 border-t border-hairline py-3 first:border-t-0"
            >
              <span
                aria-hidden="true"
                className="flex size-7 items-center justify-center rounded-full bg-cobalt text-footnote font-bold text-on-cobalt"
              >
                {index + 1}
              </span>
              <div>
                <p className="m-0 text-body">
                  {claim.kind === 'goi_y' && (
                    <span className="mr-1 font-semibold text-ink-2">Gợi ý, không đổi plan:</span>
                  )}
                  {claim.text}
                </p>
                <ul
                  className="m-0 mt-1.5 flex list-none flex-wrap gap-1.5 p-0"
                  aria-label="Dẫn chứng"
                >
                  {claim.evidence.map(({ metric_id, value }) => (
                    <li key={metric_id}>
                      <Pill tone="cobalt">{evidenceText(metric_id, value)}</Pill>
                    </li>
                  ))}
                </ul>
              </div>
            </li>
          ))}
        </ol>
      )}
      {rejected.length > 0 && (
        <InfoNote title={`${rejected.length} câu đã bị loại`}>
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {rejected.map((claim, index) => (
              <li key={`${index}-${claim.text}`}>
                “{claim.text}” {rejectText(claim.reasons)}
              </li>
            ))}
          </ul>
        </InfoNote>
      )}
      {error && (
        <p className="m-0 text-body text-err" role="alert">
          {error}
        </p>
      )}
      <p className="m-0 text-footnote text-ink-2">
        AI chỉ nhận số liệu app đã tính của buổi này; không nhận GPS, tên buổi hay ghi chú. Mỗi câu
        phải dẫn tới số liệu, và app so lại từng con số trước khi hiện. Viết lúc{' '}
        {timeText(review.createdAt)} · {review.model}.
      </p>
      {write('Viết lại')}
    </Card>
  );
}
