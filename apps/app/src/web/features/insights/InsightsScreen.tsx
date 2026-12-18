import type { Insights } from '@run-planner/contracts';
import { Button, Card, ListGroup, ListRow, SourceTag, StatTile } from '@run-planner/ui';
import { useEffect, useState, type MouseEventHandler } from 'react';
import { formatPlanDate, formatPlanTime, workoutLabel } from '../plans';
import { PLAN_DATA_PATH } from '../../lib/plan-attempt';
import { fetchInsights } from './api';
import { LoadHeatmapCard, Vo2maxCard } from './ExtraMetrics';
import {
  distanceLabel,
  formatKm,
  formatRatio,
  formatSleep,
  predictionMethod,
  predictionUnavailable,
  trendText,
} from './insights-format';

const bpm = (value: number) => `${value} bpm`;
const ms = (value: number) => `${value} ms`;

/**
 * Dải HRV bình thường (vùng tô) và TB 7 ngày (chấm), chỉ để nhìn nhanh (T66). Số liệu nằm ở câu
 * chữ ngay dưới, nên hình ẩn với trình đọc màn hình.
 */
function HrvBandBar({ band, mean7 }: { band: NonNullable<Insights['hrvBand']>; mean7: number }) {
  const lo = Math.min(band.lowMs, mean7);
  const hi = Math.max(band.highMs, mean7);
  const pad = Math.max(2, (hi - lo) * 0.25);
  const pos = (value: number) => `${((value - (lo - pad)) / (hi - lo + 2 * pad)) * 100}%`;
  const below = mean7 < band.lowMs;
  return (
    <div className="relative h-6" aria-hidden="true">
      <div className="absolute inset-x-0 top-2.5 h-1 rounded-full bg-track" />
      <div
        className="absolute top-1.5 h-3 rounded-full bg-good-bg"
        style={{ left: pos(band.lowMs), right: `calc(100% - ${pos(band.highMs)})` }}
      />
      <div
        className={`absolute top-1 size-4 -translate-x-1/2 rounded-full border-2 border-card ${below ? 'bg-warn' : 'bg-cobalt'}`}
        style={{ left: pos(mean7) }}
      />
    </div>
  );
}

function HealthCard({
  health,
  hrvBand,
}: {
  health: Insights['health'];
  hrvBand: Insights['hrvBand'];
}) {
  const tiles = [
    { label: 'Nhịp tim nghỉ', ...trendText(health.restingHr, bpm) },
    { label: 'HRV đêm', ...trendText(health.hrvMs, ms) },
    { label: 'Giấc ngủ', ...trendText(health.sleepDurationS, formatSleep) },
  ];
  return (
    <Card
      title="Sức khoẻ"
      aside={
        <span className="flex gap-1">
          <SourceTag source="garmin" />
          <SourceTag source="rule" />
        </span>
      }
    >
      <div className="grid gap-2 min-[600px]:grid-cols-3">
        {tiles.map(({ label, value, note }) => (
          <StatTile key={label} label={label} value={value} note={note} />
        ))}
      </div>
      <p className="m-0 text-[13px] text-ink-2">
        Trung bình của số đo thật, không ước lượng ngày thiếu. Quy tắc app: tính các ngày trước hôm
        nay, TB 7 ngày cần ít nhất 4 ngày đo, TB 28 ngày cần ít nhất 14 ngày đo.
      </p>
      {hrvBand && health.hrvMs.last7 && (
        <HrvBandBar band={hrvBand} mean7={health.hrvMs.last7.mean} />
      )}
      <p className="m-0 text-base tabular-nums">
        {hrvBand
          ? `Dải HRV bình thường của bạn: ${hrvBand.lowMs}–${hrvBand.highMs} ms (${hrvBand.baselineNights} đêm trong 60 ngày trước).`
          : 'Dải HRV bình thường: cần ít nhất 14 đêm đo trong 60 ngày trước.'}
      </p>
      <p className="m-0 text-[13px] text-ink-2">
        Dải HRV là trung bình ± 0,5 độ lệch chuẩn của ln(HRV) (nghiên cứu: Plews 2012, Vesterinen
        2016). TB 7 ngày dưới dải thì màn Hôm nay xếp mức sẵn sàng Thấp.
      </p>
    </Card>
  );
}

function LoadCard({ load }: { load: Insights['load'] }) {
  return (
    <Card title="Tải 7 ngày / 28 ngày" aside={<SourceTag source="rule" />}>
      <StatTile
        label="Km 7 ngày chia km trung bình mỗi tuần của 28 ngày"
        value={load.ratio === null ? 'Chưa có buổi chạy' : formatRatio(load.ratio)}
        note="Chỉ để theo dõi xu hướng tải"
      />
      <p className="m-0 text-[13px] text-ink-2">
        7 ngày: {formatKm(load.last7Km)} · trung bình tuần (28 ngày): {formatKm(load.weeklyAvg28Km)}
      </p>
    </Card>
  );
}

function PredictionCard({
  predictions,
  hidden,
  onLink,
}: {
  predictions: Insights['predictions'];
  hidden: Insights['predictionsHidden'];
  onLink: MouseEventHandler<HTMLAnchorElement>;
}) {
  if (hidden === 'par_q') {
    return (
      <Card title="Dự đoán thành tích">
        <p className="m-0 text-base text-ink-2">
          PAR-Q+ có câu trả lời "Có", nên app chưa đặt mục tiêu thành tích. Hãy hỏi ý kiến bác sĩ
          trước khi chạy hết sức.
        </p>
      </Card>
    );
  }
  if (!predictions) {
    return (
      <Card title="Dự đoán thành tích">
        <p className="m-0 text-base text-ink-2">
          Chưa có mốc hợp lệ. Chạy test 3K hoặc 5K (hoặc nhập kết quả race gần đây) để app quy đổi.
        </p>
        <Button href={PLAN_DATA_PATH} variant="secondary" onClick={onLink}>
          Dữ liệu lập plan
        </Button>
      </Card>
    );
  }
  const { benchmark, items } = predictions;
  return (
    <Card title="Dự đoán thành tích" aside={<SourceTag source="formula" />}>
      <ListGroup aria-label="Dự đoán theo cự ly">
        {items.map((item) => (
          <ListRow
            key={item.distanceM}
            title={distanceLabel(item.distanceM)}
            description={
              item.status === 'predicted'
                ? predictionMethod[item.method]
                : predictionUnavailable[item.reason]
            }
            value={
              item.status === 'predicted' ? (
                <span className="font-semibold tabular-nums">{formatPlanTime(item.timeS)}</span>
              ) : (
                '—'
              )
            }
          />
        ))}
      </ListGroup>
      {benchmark.hot && (
        <p className="m-0 rounded-[10px] bg-warn-bg p-3 text-[15px]">
          Mốc chạy lúc nóng, pace có thể chậm hơn sức thật. Nên test lại khi trời mát.
        </p>
      )}
      <p className="m-0 text-[13px] text-ink-2">
        Quy đổi từ mốc {distanceLabel(benchmark.distanceM)} {formatPlanTime(benchmark.timeS)} ngày{' '}
        {formatPlanDate(benchmark.date)}: Riegel (k = 1,07) tới HM; marathon dùng Model 1 của
        Vickers & Vertosick 2016.
      </p>
      <div className="flex flex-col gap-1 text-[13px] text-ink-2">
        <SourceTag source="rule" />
        <p className="m-0">
          Marathon: chỉ nhận mốc 5K, 10K hoặc HM; km tuần lấy trung bình 4 tuần
          {predictions.avgWeeklyKm === null ? '' : ` (${formatKm(predictions.avgWeeklyKm)})`}; mốc
          coi như đường đua bình thường, không chỉnh theo đường khó hay nhanh.
        </p>
      </div>
    </Card>
  );
}

function ReviewCard({ review }: { review: Insights['review'] }) {
  if (!review) {
    return (
      <Card title="Đánh giá plan">
        <p className="m-0 text-base text-ink-2">Chưa có plan đang áp dụng.</p>
      </Card>
    );
  }
  return (
    <Card title="Đánh giá plan" aside={<SourceTag source="app" />}>
      <p className="m-0 text-base">
        {review.plan.name}: từ {formatPlanDate(review.from)} tới hôm nay
      </p>
      <div className="grid grid-cols-2 gap-2">
        <StatTile
          label="Bài đã tới ngày"
          value={review.plannedWorkouts}
          note={`Ghép được ${review.matchedWorkouts} bài với buổi chạy`}
        />
        <StatTile
          label="Km thực tế"
          value={formatKm(review.actualKm)}
          note={`Kế hoạch ${formatKm(review.plannedKm)}`}
        />
      </div>
      {review.byPurpose.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-[15px] tabular-nums">
            <caption className="sr-only">Kết quả theo loại bài</caption>
            <thead className="text-[13px] text-ink-2">
              <tr>
                <th scope="col" className="py-1 pr-2 font-medium">
                  Loại bài
                </th>
                <th scope="col" className="px-1 font-medium">
                  Bài
                </th>
                <th scope="col" className="px-1 font-medium">
                  Đạt
                </th>
                <th scope="col" className="px-1 font-medium">
                  Gắn cờ
                </th>
                <th scope="col" className="px-1 font-medium">
                  Không đạt
                </th>
              </tr>
            </thead>
            <tbody>
              {review.byPurpose.map((row) => (
                <tr key={row.purpose} className="border-t border-hairline">
                  <th scope="row" className="py-2 pr-2 font-normal">
                    {workoutLabel[row.purpose]}
                  </th>
                  <td className="px-1">
                    {row.matched}/{row.planned}
                  </td>
                  <td className="px-1">{row.allPass}</td>
                  <td className="px-1">{row.flagged}</td>
                  <td className="px-1">{row.failed}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="m-0 text-[13px] text-ink-2">
        Bài: số bài ghép được trên số bài đã tới ngày. Mỗi bài xếp theo tiêu chí kém nhất; bài còn
        thiếu dữ liệu không vào cột nào. Không gộp thành điểm tổng (spec §11.3).
      </p>
    </Card>
  );
}

export function InsightsScreen({
  onPlanData,
  onHistory,
}: {
  onPlanData: MouseEventHandler<HTMLAnchorElement>;
  /** Mở màn Lịch sử chạy (T67). */
  onHistory: MouseEventHandler<HTMLAnchorElement>;
}) {
  const [state, setState] = useState<{ data?: Insights; error?: string }>({});
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let current = true;
    void fetchInsights().then((result) => {
      if (current) setState(result);
    });
    return () => {
      current = false;
    };
  }, [attempt]);
  const retry = () => {
    setState({});
    setAttempt((value) => value + 1);
  };
  return (
    <main className="mx-auto box-border flex w-full max-w-[430px] flex-col gap-4 px-4 pt-[max(20px,env(safe-area-inset-top))] pb-6 min-[900px]:max-w-[1192px] min-[900px]:px-10 min-[900px]:pt-8">
      <div className="flex items-center justify-between gap-3">
        <h1 className="m-0 text-large-title font-bold">Chỉ số</h1>
        <Button href="/activities" variant="secondary" onClick={onHistory}>
          Lịch sử chạy
        </Button>
      </div>
      {state.error ? (
        <Card as="div" tone="warn">
          <p role="alert" className="m-0 text-base">
            {state.error}
          </p>
          <Button variant="secondary" className="self-start" onClick={retry}>
            Thử lại
          </Button>
        </Card>
      ) : !state.data ? (
        <p className="m-0 text-base text-ink-2" role="status">
          Đang tải chỉ số…
        </p>
      ) : (
        <div className="grid gap-4 min-[900px]:grid-cols-2">
          <HealthCard health={state.data.health} hrvBand={state.data.hrvBand} />
          <LoadCard load={state.data.load} />
          <Vo2maxCard vo2max={state.data.vo2max} />
          <LoadHeatmapCard heatmap={state.data.loadHeatmap} today={state.data.today} />
          <PredictionCard
            predictions={state.data.predictions}
            hidden={state.data.predictionsHidden}
            onLink={onPlanData}
          />
          <ReviewCard review={state.data.review} />
        </div>
      )}
    </main>
  );
}
