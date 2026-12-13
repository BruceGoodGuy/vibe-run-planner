import type { WorkoutSegmentNode } from '@run-planner/contracts';

type Segment = Exclude<WorkoutSegmentNode, { repeat: number }>;

function duration(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return `${minutes ? `${minutes}m` : ''}${rest || !minutes ? `${rest}s` : ''}`;
}

const pace = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

/** Dải bpm ghi bằng chữ: cú pháp chỉ nhận % theo mức cài ở intervals.icu, có thể lệch với app. */
function bpm(min: number | null, max: number | null): string {
  if (min !== null && max !== null) return ` nhịp tim ${min}-${max}`;
  if (max !== null) return ` nhịp tim tối đa ${max}`;
  return min === null ? '' : ` nhịp tim từ ${min}`;
}

/**
 * Một dòng: chữ trước độ dài là ghi chú hiện trên đồng hồ, chữ sau là mục tiêu. `mtr` là mét (`m` là
 * phút). https://forum.intervals.icu/t/workout-builder-syntax-quick-guide/123701
 */
function line({ zone, distanceM, durationS, target }: Segment): string {
  const note = zone === 'test' ? 'Test' : `Vùng ${zone}`;
  const length = distanceM ? `${Math.round(distanceM)}mtr` : duration(durationS);
  switch (target.method) {
    case 'pace': {
      const { fastS, slowS } = target.pace;
      return `- ${note} ${length} ${pace(slowS)}-${pace(fastS)}/km Pace`;
    }
    case 'heart_rate':
      return `- ${note}${bpm(target.zone.minBpm, target.zone.maxBpm)} ${length}`;
    case 'rpe':
      return `- ${note} RPE ${target.min}-${target.max} ${length}`;
  }
}

/** Bài tập ở dạng chữ của intervals.icu. Chỉ chép số đã có, không tính số mới. */
export function workoutText(steps: readonly WorkoutSegmentNode[]): string {
  const blocks: string[] = [];
  let single: string[] = [];
  const flush = () => {
    if (single.length) blocks.push(single.join('\n'));
    single = [];
  };
  for (const node of steps) {
    if ('repeat' in node) {
      flush();
      // Khối lặp cần dòng trống trước và sau.
      blocks.push([`${node.repeat}x`, ...node.steps.map(line)].join('\n'));
    } else single.push(line(node));
  }
  flush();
  return blocks.join('\n\n');
}
