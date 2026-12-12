import type { WorkoutEdit } from '@run-planner/contracts';
import { formatNumberVi } from '@run-planner/ui';

/** Trạng thái form: số lượng giữ dạng chữ để ô nhập được phép trống khi đang gõ. */
export type DraftStep = {
  readonly key: string;
  readonly zone: string;
  readonly unit: 'm' | 'min' | 's';
  readonly amount: string;
};
export type DraftRepeat = {
  readonly key: string;
  readonly repeat: number;
  readonly steps: readonly DraftStep[];
};
export type DraftNode = DraftStep | DraftRepeat;
export type WorkoutDraft = {
  readonly title: string;
  readonly kind: WorkoutEdit['kind'];
  readonly date: string;
  readonly steps: readonly DraftNode[];
};

export const REPEAT_LIMITS = { min: 2, max: 12 } as const;
export const unitLabels: Record<DraftStep['unit'], string> = {
  m: 'mét',
  min: 'phút',
  s: 'giây',
};
export const workoutKindLabels: Record<WorkoutEdit['kind'], string> = {
  easy: 'Chạy nhẹ',
  recovery: 'Hồi phục',
  long: 'Chạy dài',
  tempo: 'Tempo',
  interval: 'Interval',
  race_specific: 'Pace race',
};

export const newStep = (zone = 'E'): DraftStep => ({
  key: crypto.randomUUID(),
  zone,
  unit: 'm',
  amount: '1000',
});

type Step = Exclude<WorkoutEdit['steps'][number], { repeat: number }>;

function toDraftStep(step: Step): DraftStep {
  const key = crypto.randomUUID();
  if ('distance_m' in step)
    return { key, zone: step.zone, unit: 'm', amount: String(step.distance_m) };
  const minutes = step.duration_s / 60;
  return Number.isInteger(minutes)
    ? { key, zone: step.zone, unit: 'min', amount: String(minutes) }
    : { key, zone: step.zone, unit: 's', amount: String(step.duration_s) };
}

export function toDraft({ title, kind, date, steps }: WorkoutEdit): WorkoutDraft {
  return {
    title,
    kind,
    date,
    steps: steps.map((node) =>
      'repeat' in node
        ? { key: crypto.randomUUID(), repeat: node.repeat, steps: node.steps.map(toDraftStep) }
        : toDraftStep(node),
    ),
  };
}

/** Số nguyên mét hoặc giây, hoặc `null` khi ô nhập trống, lẻ hay vượt giới hạn. */
export function stepAmount({ unit, amount }: Pick<DraftStep, 'unit' | 'amount'>): number | null {
  if (!/^\d{1,6}$/.test(amount)) return null;
  const value = Number(amount) * (unit === 'min' ? 60 : 1);
  return value >= 1 && value <= (unit === 'm' ? 100_000 : 86_400) ? value : null;
}

function fromDraftStep(step: DraftStep) {
  const value = stepAmount(step);
  return step.unit === 'm'
    ? { zone: step.zone, distance_m: value }
    : { zone: step.zone, duration_s: value };
}

/** Dữ liệu gửi máy chủ. Nơi gọi kiểm bằng `WorkoutEditSchema`. */
export function fromDraft({ title, kind, date, steps }: WorkoutDraft) {
  return {
    title: title.trim(),
    kind,
    date,
    steps: steps.map((node) =>
      'repeat' in node
        ? { repeat: node.repeat, steps: node.steps.map(fromDraftStep) }
        : fromDraftStep(node),
    ),
  };
}

export function amountText(step: DraftStep): string {
  const value = stepAmount(step);
  if (value === null) return 'chưa nhập';
  if (step.unit === 'm' && value >= 1000) return `${formatNumberVi(value / 1000, 3)} km`;
  return `${formatNumberVi(Number(step.amount))} ${step.unit === 'm' ? 'm' : unitLabels[step.unit]}`;
}

/** Đổi chỗ với phần tử kế bên. Ra ngoài danh sách thì giữ nguyên. */
export function moved<T>(items: readonly T[], index: number, by: -1 | 1): readonly T[] {
  const target = index + by;
  if (target < 0 || target >= items.length) return items;
  const next = [...items];
  [next[index], next[target]] = [next[target]!, next[index]!];
  return next;
}
