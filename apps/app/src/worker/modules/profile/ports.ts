import type {
  IsoTimestamp,
  LocalDate,
  PlanProfileItems,
  ProfileEffortConfirmation,
  ProfileFacts,
} from '@run-planner/contracts';

export interface ProfileClock {
  nowMs(): number;
}

export interface ProfileRepo {
  readItems(): Promise<PlanProfileItems>;
  saveItems(
    items: PlanProfileItems,
    source: 'user' | 'garmin',
    effort?: ProfileEffortConfirmation,
  ): Promise<void>;
  resolveEffortActivityId(id: string, now: IsoTimestamp): Promise<string | undefined>;
  readTraining(
    hrFrom: LocalDate,
    historyFrom: LocalDate,
    today: LocalDate,
    now: IsoTimestamp,
  ): Promise<
    Pick<
      ProfileFacts,
      'hrMaxMeasurements' | 'effortConfirmations' | 'restingHr' | 'sleep' | 'nightHrv'
    > & {
      syncedAt: IsoTimestamp | undefined;
      historyRuns: readonly { date: LocalDate; distanceM: number }[];
    }
  >;
}
