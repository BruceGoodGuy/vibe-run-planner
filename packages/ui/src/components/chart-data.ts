import { formatNumberVi } from '../lib/format';

export type ChartPoint = { label: string; value: number };

export function chartLabel(title: string, values: ChartPoint[], unit?: string) {
  return `${title}. ${values.map(({ label, value }) => `${label}: ${formatNumberVi(value)}${unit ? ` ${unit}` : ''}`).join('; ')}`;
}

export function chartScale(values: number[], includeZero: boolean) {
  const min = Math.min(...values, ...(includeZero ? [0] : []));
  const max = Math.max(...values, ...(includeZero ? [0] : []));
  return (value: number) => (min === max ? 0.5 : (value - min) / (max - min));
}
