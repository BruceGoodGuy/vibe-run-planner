import type { Insights } from '@run-planner/contracts';
import { Card, SourceTag, StatTile, formatNumberVi } from '@run-planner/ui';
import { formatPlanDate, formatShortWeekday } from '../plans';

const vo2 = (value: number) => formatNumberVi(value, 1);
/** Ngày ngắn dd/mm cho nhãn tuần. */
const shortDate = (date: string) => formatPlanDate(date).slice(0, 5);

/** VO2 max chạy bộ của Garmin (T64): app chỉ hiển thị số Garmin ghi, không tự tính. */
export function Vo2maxCard({ vo2max }: { vo2max: Insights['vo2max'] }) {
  const measured = vo2max.weeks.filter(
    (week): week is { weekStart: typeof week.weekStart; value: number } => week.value !== null,
  );
  const first = measured[0];
  const last = measured.at(-1);
  const change =
    first && last && measured.length >= 2
      ? `${last.value - first.value >= 0 ? '+' : ''}${formatNumberVi(last.value - first.value, 1)} so với tuần ${shortDate(first.weekStart)}`
      : 'Cần số đo ở ít nhất 2 tuần để so';
  return (
    <Card title="VO2 max chạy bộ" aside={<SourceTag source="garmin" />}>
      <StatTile
        label="Số Garmin gần nhất"
        value={vo2max.latest ? vo2(vo2max.latest.value) : 'Chưa có số đo'}
        note={vo2max.latest ? `Ngày ${formatPlanDate(vo2max.latest.date)} · ${change}` : undefined}
      />
      <table className="w-full border-collapse text-[13px] tabular-nums">
        <caption className="sr-only">VO2 max theo tuần, 6 tuần gần nhất</caption>
        <thead>
          <tr>
            <th scope="col" className="text-left font-medium text-ink-2">
              Tuần từ
            </th>
            <th scope="col" className="text-right font-medium text-ink-2">
              VO2 max
            </th>
          </tr>
        </thead>
        <tbody>
          {vo2max.weeks.map(({ weekStart, value }) => (
            <tr key={weekStart}>
              <th scope="row" className="text-left font-normal">
                {shortDate(weekStart)}
              </th>
              <td className="text-right">{value === null ? '–' : vo2(value)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="m-0 text-[13px] text-ink-2">
        Số do đồng hồ Garmin ước tính và gửi qua intervals.icu. Mỗi tuần lấy số đo cuối cùng.
      </p>
    </Card>
  );
}

function cellText(day: Insights['loadHeatmap']['weeks'][number]['days'][number]): string {
  if (day.load === null) return 'không chạy';
  const missing = day.missingRpe > 0 ? `, ${day.missingRpe} buổi chưa có RPE` : '';
  return `tải ${day.load}${missing}`;
}

/**
 * Độ khó từng ngày (T64): tổng tải session-RPE (RPE × phút) của các buổi đã chạy. Ô đậm nhạt theo
 * ngày nặng nhất trong 5 tuần, không phải ngưỡng.
 */
export function LoadHeatmapCard({
  heatmap,
  today,
}: {
  heatmap: Insights['loadHeatmap'];
  today: string;
}) {
  const max = heatmap.maxDayLoad;
  return (
    <Card
      title="Độ khó từng ngày"
      aside={<SourceTag source="formula" />}
      className="min-[900px]:col-span-2"
    >
      <div className="grid gap-1" aria-hidden="true">
        <div className="grid grid-cols-[52px_repeat(7,1fr)] gap-1 text-xs text-ink-2">
          <span />
          {heatmap.weeks[0]?.days.map(({ date }) => (
            <span key={date} className="text-center">
              {formatShortWeekday(date)}
            </span>
          ))}
        </div>
        {heatmap.weeks.map((week) => (
          <div key={week.weekStart} className="grid grid-cols-[52px_repeat(7,1fr)] gap-1">
            <span className="self-center text-xs text-ink-2 tabular-nums">
              {shortDate(week.weekStart)}
            </span>
            {week.days.map((day) => (
              <span
                key={day.date}
                className={`relative h-8 rounded-md border ${day.date === today ? 'border-ink' : 'border-transparent'} bg-track`}
              >
                {day.load !== null && max > 0 && day.load > 0 && (
                  <span
                    className="absolute inset-0 rounded-md bg-cobalt"
                    style={{ opacity: 0.15 + 0.85 * (day.load / max) }}
                  />
                )}
                {day.missingRpe > 0 && (
                  <span className="absolute top-0.5 right-1 text-[10px] font-semibold text-ink">
                    ?
                  </span>
                )}
              </span>
            ))}
          </div>
        ))}
      </div>
      <table className="sr-only">
        <caption>Điểm tải theo ngày, 5 tuần gần nhất</caption>
        <thead>
          <tr>
            <th scope="col">Tuần từ</th>
            <th scope="col">Từng ngày, thứ Hai tới Chủ nhật</th>
            <th scope="col">Tổng tuần</th>
          </tr>
        </thead>
        <tbody>
          {heatmap.weeks.map((week) => (
            <tr key={week.weekStart}>
              <th scope="row">{shortDate(week.weekStart)}</th>
              <td>{week.days.map(cellText).join('; ')}</td>
              <td>{week.total}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="m-0 text-base">
        {heatmap.hardestWeekStart
          ? `Tuần nặng nhất: tuần từ ${shortDate(heatmap.hardestWeekStart)}.`
          : 'Chưa có buổi chạy nào có RPE trong 5 tuần.'}
      </p>
      <p className="m-0 text-[13px] text-ink-2">
        Điểm tải = RPE × số phút (Foster 2001), cộng các buổi trong ngày. Ô càng đậm càng gần ngày
        nặng nhất trong 5 tuần. Dấu ? là buổi chưa check-in RPE nên chưa được tính.
      </p>
    </Card>
  );
}
