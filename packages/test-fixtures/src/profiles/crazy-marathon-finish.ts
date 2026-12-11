import { CrazyPlanSnapshotSchema } from '@run-planner/contracts';
import { crazy42 } from './crazy-42';

/** Marathon dưới ngưỡng 24 km dù đã có mốc hợp lệ. */
export const crazyMarathonFinish = CrazyPlanSnapshotSchema.parse({
  ...crazy42,
  race: { ...crazy42.race, date: '2027-01-18' },
  longestRunKm: 23.9,
});
