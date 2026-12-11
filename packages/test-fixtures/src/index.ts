import type { CrazyPlanSnapshot, PlanPreparationSnapshot } from '@run-planner/contracts';
import { crazy22, crazy22BeforeTest } from './profiles/crazy-22';
import { crazy42 } from './profiles/crazy-42';
import { crazy7 } from './profiles/crazy-7';
import { crazyMarathonFinish } from './profiles/crazy-marathon-finish';
import {
  halfMarathon,
  injured,
  marathon,
  marathonShortLongRun,
  novice,
  staleFiveK,
  tenK,
} from './profiles/standard';

export type GoldenProfile =
  | { id: string; kind: 'standard'; snapshot: PlanPreparationSnapshot }
  | { id: string; kind: 'crazy'; snapshot: CrazyPlanSnapshot };

export const GOLDEN_PROFILES = [
  { id: 's1', kind: 'standard', snapshot: novice },
  { id: 's2', kind: 'standard', snapshot: tenK },
  { id: 's3', kind: 'standard', snapshot: halfMarathon },
  { id: 's4', kind: 'standard', snapshot: injured },
  { id: 's5', kind: 'standard', snapshot: marathon },
  { id: 's6', kind: 'standard', snapshot: marathonShortLongRun },
  { id: 's7', kind: 'standard', snapshot: staleFiveK },
  { id: 'c1', kind: 'crazy', snapshot: crazy7 },
  { id: 'c2', kind: 'crazy', snapshot: crazy22BeforeTest },
  { id: 'c3', kind: 'crazy', snapshot: crazy22 },
  { id: 'c4', kind: 'crazy', snapshot: crazy42 },
  { id: 'c5', kind: 'crazy', snapshot: crazyMarathonFinish },
] as const satisfies readonly GoldenProfile[];
