import type { BenchmarkFlagCode } from '@run-planner/contracts';

export const CRAZY_PROGRESS_SUPPRESS_FLAGS: ReadonlySet<BenchmarkFlagCode> = new Set([
  'SHORT_SLEEP',
  'LEG_GYM_48H',
]);

export const CRAZY_RETEST_FLAGS: ReadonlySet<BenchmarkFlagCode> = new Set([
  'HOT',
  ...CRAZY_PROGRESS_SUPPRESS_FLAGS,
]);
