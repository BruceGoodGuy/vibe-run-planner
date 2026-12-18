import type { ActivityMetricsV1, ActivityRoute } from '@run-planner/contracts';
import { Button, Card, ConfirmDialog, LineChart, SourceTag } from '@run-planner/ui';
import { useState } from 'react';
import { deleteActivityRoute } from './api';
import { RouteMap } from './RouteMap';

/** Thẻ đường chạy (T67): hình trên nền trống, kèm nút xoá đường chạy. */
export function RouteCard({
  activityId,
  route,
}: {
  readonly activityId: string;
  readonly route: ActivityRoute;
}) {
  const [shown, setShown] = useState(true);
  if (!shown)
    return (
      <Card title="Đường chạy">
        <p role="status" className="m-0 text-body text-ink-2">
          Đã xoá đường chạy của buổi này.
        </p>
      </Card>
    );
  return (
    <Card title="Đường chạy" aside={<SourceTag source="garmin" />}>
      <RouteMap route={route} />
      <p className="m-0 text-footnote text-ink-2">
        Màu theo pace từng đoạn. App bỏ 200 m đầu và cuối để không lộ nơi bạn xuất phát.
      </p>
      <ConfirmDialog
        title="Xoá đường chạy?"
        description="Chỉ xoá hình đường chạy của buổi này. Số km, pace và nhịp tim vẫn giữ."
        trigger={<Button variant="secondary">Xoá đường chạy</Button>}
        confirmLabel="Xoá đường chạy"
        danger
        errorMessage="Chưa xoá được. Hãy thử lại."
        onConfirm={async () => {
          await deleteActivityRoute(activityId);
          setShown(false);
        }}
      />
    </Card>
  );
}

/** Nhịp tim và guồng chân theo từng km (T67). Thiếu số đo thì không vẽ biểu đồ đó. */
export function KmTrends({ metrics }: { readonly metrics: ActivityMetricsV1 }) {
  const hr = metrics.kmSplits.flatMap((split, index) =>
    split.avgHr === null ? [] : [{ label: `KM ${index + 1}`, value: Math.round(split.avgHr) }],
  );
  const km = metrics.segments.status === 'ok' ? metrics.segments.value.km : [];
  const cadence = km.flatMap((split, index) =>
    split.avgCadenceSpm === null
      ? []
      : [{ label: `KM ${index + 1}`, value: Math.round(split.avgCadenceSpm) }],
  );
  if (hr.length < 2 && cadence.length < 2) return null;
  return (
    <Card title="Theo từng km" aside={<SourceTag source="formula" />}>
      {hr.length >= 2 && (
        <section aria-label="Nhịp tim theo km" className="grid gap-1">
          <h3 className="m-0 text-subhead font-semibold">Nhịp tim (nhịp/phút)</h3>
          <LineChart label="Nhịp tim trung bình từng km" data={hr} unit="nhịp/phút" tone="err" />
        </section>
      )}
      {cadence.length >= 2 && (
        <section aria-label="Guồng chân theo km" className="grid gap-1">
          <h3 className="m-0 text-subhead font-semibold">Guồng chân (bước/phút)</h3>
          <LineChart label="Guồng chân trung bình từng km" data={cadence} unit="bước/phút" />
        </section>
      )}
    </Card>
  );
}
