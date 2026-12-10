import type { Result, SyncedActivity, SyncedHealthDay } from '@run-planner/contracts';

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

export type SourceActivity = Omit<SyncedActivity, 'fitObjectKey'> & {
  readonly hasOriginalFit: boolean;
};

export interface ActivitySource {
  listActivities(
    window: SyncWindow & { readonly from: string },
    cursor: string | null,
  ): Promise<Result<SyncPage<SourceActivity>, SourceError>>;
  downloadFit(sourceActivityId: string): Promise<Result<Uint8Array, SourceError>>;
}

export interface HealthSource {
  listHealth(
    window: SyncWindow,
    cursor: string | null,
  ): Promise<Result<SyncPage<SyncedHealthDay>, SourceError>>;
}

export interface BlobStore {
  putIfAbsent(key: string, bytes: Uint8Array): Promise<void>;
}
