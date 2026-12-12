import type {
  ActivityAnalysisHistoryEntry,
  ActivityMetricsV1,
  ActivityRecord,
  IsoTimestamp,
  LocalDate,
  PlanProfileItems,
  ProfileFacts,
  RepoError,
  Result,
} from '@run-planner/contracts';

/** Cả hai repo lấy từ cùng `createRepos(...).forUser(userId)`. */
export interface AnalysisDeps {
  readonly activities: {
    get(id: string): Promise<Result<ActivityRecord, RepoError>>;
    latestRpe(id: string, asOf: IsoTimestamp): Promise<Result<number | undefined, RepoError>>;
    listPaceSegments(
      from: LocalDate,
      before: LocalDate,
    ): Promise<Result<ActivityAnalysisHistoryEntry[], RepoError>>;
    saveMetrics(
      id: string,
      metrics: ActivityMetricsV1,
    ): Promise<Result<void, RepoError | 'metrics_too_large'>>;
  };
  readonly planProfile: {
    readItems(): Promise<Pick<PlanProfileItems, 'lthr'>>;
    readTraining(
      hrFrom: LocalDate,
      historyFrom: LocalDate,
      today: LocalDate,
      now: IsoTimestamp,
    ): Promise<Pick<ProfileFacts, 'effortConfirmations' | 'hrMaxMeasurements'>>;
  };
}
