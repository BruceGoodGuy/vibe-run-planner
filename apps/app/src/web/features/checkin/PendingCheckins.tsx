import type { CheckinActivity } from '@run-planner/contracts';
import { Card, ListGroup, ListRow } from '@run-planner/ui';
import { useEffect, useState, type MouseEventHandler } from 'react';
import { checkinApi } from './api';
import { activityContext, checkinHref } from './checkin-text';

/**
 * Thẻ tạm trên Hôm nay: buổi chạy 7 ngày gần nhất chưa check-in (T22). T25 làm lại giao diện.
 * Không có buổi nào hoặc lỗi thì không hiện gì.
 */
export function PendingCheckins({
  onLink,
}: {
  readonly onLink: MouseEventHandler<HTMLAnchorElement>;
}) {
  const [items, setItems] = useState<CheckinActivity[]>([]);
  useEffect(() => {
    const controller = new AbortController();
    void checkinApi.pending(controller.signal).then((result) => {
      if (!controller.signal.aborted && result.data) setItems(result.data.items);
    });
    return () => controller.abort();
  }, []);
  if (items.length === 0) return null;
  return (
    <Card as="section" title="Chờ check-in" className="max-w-[720px]">
      <ListGroup>
        {items.map((item) => (
          <ListRow
            key={item.id}
            href={checkinHref(item.id)}
            onClick={onLink}
            title={activityContext(item)}
          />
        ))}
      </ListGroup>
    </Card>
  );
}
