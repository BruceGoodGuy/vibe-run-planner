import type {
  FitActivity,
  FitDecodeError,
  PlannedWorkout,
  PushedWorkout,
  Result,
  SourceActivity,
  SyncedActivity,
  SyncedHealthDay,
  SyncSource,
  WorkoutPushError,
  WorkoutPushItem,
  WorkoutSegment,
} from '@run-planner/contracts';

export const INTERVALS_SYNC_SOURCE = 'intervals_icu';

export type SourceError =
  'unauthorized' | 'rate_limited' | 'network' | 'invalid_response' | 'fit_too_large';

export interface SyncWindow {
  readonly lastSyncedAt: string | null;
  readonly through: string;
}

export interface SyncPage<T> {
  readonly items: readonly T[];
  readonly nextCursor: string | null;
}

export interface FitDownload {
  readonly body: ReadableStream<Uint8Array> | null;
  readonly contentLength: string | null;
}

export interface ActivitySource {
  listActivities(
    // `from` là mốc danh nghĩa. Adapter có thể đọc chồng để lấy activity đến muộn.
    window: SyncWindow & { readonly from: string },
    cursor: string | null,
  ): Promise<Result<SyncPage<SourceActivity>, SourceError>>;
  /** Trả stream FIT gốc để bộ đọc áp trần. Nếu cần giải nén, adapter cũng áp trần đầu vào. */
  downloadFit(sourceActivityId: string): Promise<Result<FitDownload, SourceError>>;
}

export interface HealthSource {
  /** Chỉ chuyển các số đo đã xác minh thuộc nguồn Garmin đang đồng bộ. */
  listHealth(
    window: SyncWindow,
    cursor: string | null,
  ): Promise<Result<SyncPage<SyncedHealthDay>, SourceError>>;
}

/** Giải mã file FIT (T10). Cài đặt: `fitsdkDecoder()` trong `@run-planner/adapters`. */
export interface FitDecoder {
  decode(bytes: Uint8Array): Result<FitActivity, FitDecodeError>;
}

export interface BlobStore {
  putIfAbsent(key: string, bytes: Uint8Array): Promise<void>;
}

/** Kho dữ liệu đã giới hạn theo một người dùng. */
export interface SyncStore {
  readonly activities: {
    getFitObjectKey(
      source: SyncedActivity['source'],
      sourceActivityId: string,
    ): Promise<string | null>;
    importFromSync(activity: SyncedActivity): Promise<void>;
  };
  readonly healthDaily: {
    mergeFromSync(day: SyncedHealthDay, observedAt: string): Promise<void>;
  };
  readonly syncState: {
    get(source: SyncSource): Promise<{ readonly lastSyncedAt: string } | null>;
    advance(source: SyncSource, through: string): Promise<void>;
    fail(source: SyncSource, code: string, at: string): Promise<void>;
    lastError(
      source: SyncSource,
    ): Promise<{ readonly code: string; readonly failedAt: string } | null>;
  };
}

/** Nơi nhận bài đã lên lịch. Cài đặt: `intervalsWorkoutSink()` trong `@run-planner/adapters`. */
export interface WorkoutSink {
  upsert(
    workouts: readonly PlannedWorkout[],
  ): Promise<Result<ReadonlyMap<string, string>, WorkoutPushError>>;
  remove(workouts: readonly PushedWorkout[]): Promise<Result<void, WorkoutPushError>>;
}

interface PushContent {
  readonly id: string;
  readonly localDate: string;
  readonly title: string;
  readonly structure: string;
}

/** Trạng thái gửi bài của một người dùng. */
export interface WorkoutPushStore {
  list(from: string): Promise<WorkoutPushItem[]>;
  claimUpserts(window: { from: string; to: string; staleBefore: string }): Promise<
    {
      readonly content: PushContent;
      /** Tên plan đang áp dụng, để đặt tên bài trên lịch (T74). */
      readonly planName: string | null;
      /** `null` khi cấu trúc bài trong DB không đọc được. */
      readonly segments: readonly WorkoutSegment[] | null;
    }[]
  >;
  markSent(sent: readonly { content: PushContent; eventId: string }[]): Promise<boolean>;
  markFailed(ids: readonly string[], error: WorkoutPushError, stop: boolean): Promise<void>;
  findRemovals(window: { from: string; staleBefore: string }): Promise<PushedWorkout[]>;
  markRemoved(ids: readonly string[]): Promise<void>;
  blockRemovals(ids: readonly string[]): Promise<void>;
  retry(): Promise<void>;
}
