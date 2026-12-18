import type { ActivityRoute } from '@run-planner/contracts';
import { formatNumberVi } from '@run-planner/ui';
import { paceText } from './activity-text';

/** Ba mức pace của đoạn đường, từ nhanh tới chậm (thang màu data của design system). */
const TONES = [
  { label: 'Nhanh', stroke: 'stroke-data-700', fill: 'bg-data-700' },
  { label: 'Vừa', stroke: 'stroke-data-400', fill: 'bg-data-400' },
  { label: 'Chậm', stroke: 'stroke-data-200', fill: 'bg-data-200' },
] as const;

const WIDTH = 350;
const HEIGHT = 220;
const PAD = 14;

type Segment = { x1: number; y1: number; x2: number; y2: number; pace: number | null };

/**
 * Chiếu toạ độ lên mặt phẳng (equirectangular, kinh độ nhân cos vĩ độ): đủ chính xác cho
 * quãng vài chục km, không cần thư viện bản đồ (T67, nền trống).
 */
function projectRoute(points: ActivityRoute['points']) {
  const lat0 = points.reduce((sum, [lat]) => sum + lat, 0) / points.length;
  const k = Math.cos((lat0 * Math.PI) / 180);
  const xs = points.map(([, lon]) => lon * k);
  const ys = points.map(([lat]) => -lat);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const spanX = Math.max(...xs) - minX || 1e-9;
  const spanY = Math.max(...ys) - minY || 1e-9;
  const scale = Math.min((WIDTH - 2 * PAD) / spanX, (HEIGHT - 2 * PAD) / spanY);
  const offX = (WIDTH - spanX * scale) / 2;
  const offY = (HEIGHT - spanY * scale) / 2;
  return points.map((_, i) => ({
    x: offX + ((xs[i] ?? 0) - minX) * scale,
    y: offY + ((ys[i] ?? 0) - minY) * scale,
  }));
}

function segments(route: ActivityRoute): Segment[] {
  const xy = projectRoute(route.points);
  return route.points.slice(1).map((point, i) => {
    const prev = route.points[i];
    const dm = prev ? point[2] - prev[2] : 0;
    const dt = prev ? point[3] - prev[3] : 0;
    const a = xy[i] ?? { x: 0, y: 0 };
    const b = xy[i + 1] ?? a;
    return { x1: a.x, y1: a.y, x2: b.x, y2: b.y, pace: dm > 0 && dt > 0 ? dt / (dm / 1000) : null };
  });
}

/** Gộp các đoạn liền nhau cùng màu thành một polyline, để nét liền mạch không đứt quãng. */
function runs(segs: Segment[], strokeOf: (s: Segment) => string) {
  const out: { stroke: string; points: string }[] = [];
  for (const s of segs) {
    const stroke = strokeOf(s);
    const last = out.at(-1);
    if (last?.stroke === stroke) last.points += ` ${s.x2},${s.y2}`;
    else out.push({ stroke, points: `${s.x1},${s.y1} ${s.x2},${s.y2}` });
  }
  return out;
}

/** Ngưỡng chia ba mức theo phân vị 1/3 và 2/3 của pace các đoạn. */
function thresholds(paces: number[]): [number, number] {
  const sorted = paces.toSorted((a, b) => a - b);
  const at = (q: number) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] ?? 0;
  return [at(1 / 3), at(2 / 3)];
}

/** Đường chạy vẽ trên nền trống, tô màu theo pace, chấm xuất phát và về đích. */
export function RouteMap({
  route,
  compact = false,
}: {
  readonly route: ActivityRoute;
  readonly compact?: boolean;
}) {
  const segs = segments(route);
  const paces = segs.flatMap(({ pace }) => (pace === null ? [] : [pace]));
  const [fastMax, midMax] = thresholds(paces);
  const tone = (pace: number | null) =>
    pace === null || pace > midMax ? TONES[2] : pace > fastMax ? TONES[1] : TONES[0];
  const xy = projectRoute(route.points);
  const start = xy[0];
  const end = xy.at(-1);
  const km = ((route.points.at(-1)?.[2] ?? 0) - (route.points[0]?.[2] ?? 0)) / 1000;
  const label =
    `Đường chạy khoảng ${formatNumberVi(km, 1)} km, đã bỏ 200 m đầu và cuối. ` +
    (paces.length
      ? `Pace nhanh nhất ${paceText(Math.min(...paces))}, chậm nhất ${paceText(Math.max(...paces))}.`
      : '');
  return (
    <figure className="m-0 grid gap-2">
      <svg
        role={compact ? undefined : 'img'}
        aria-label={compact ? undefined : label}
        aria-hidden={compact ? true : undefined}
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        className={compact ? 'block h-14 w-20' : 'block w-full rounded-2xl bg-subtle'}
      >
        {runs(segs, (s) => (compact ? 'stroke-cobalt' : tone(s.pace).stroke)).map((run, i) => (
          <polyline
            key={i}
            points={run.points}
            fill="none"
            className={run.stroke}
            strokeWidth={compact ? 14 : 5}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ))}
        {!compact && start && (
          <circle
            cx={start.x}
            cy={start.y}
            r={7}
            className="fill-good stroke-card"
            strokeWidth={3}
          />
        )}
        {!compact && end && (
          <circle cx={end.x} cy={end.y} r={7} className="fill-ink stroke-card" strokeWidth={3} />
        )}
      </svg>
      {!compact && (
        <figcaption
          aria-hidden="true"
          className="flex flex-wrap gap-x-4 gap-y-1 text-footnote text-ink-2"
        >
          {TONES.map(({ label: name, fill }) => (
            <span key={name} className="inline-flex items-center gap-1.5">
              <span className={`inline-block h-2 w-4 rounded-full ${fill}`} />
              {name}
            </span>
          ))}
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-full bg-good" />
            Xuất phát
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-full bg-ink" />
            Về đích
          </span>
        </figcaption>
      )}
    </figure>
  );
}
