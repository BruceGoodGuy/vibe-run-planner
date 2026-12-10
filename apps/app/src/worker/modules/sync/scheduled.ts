import { err, ok, type Result } from '@run-planner/contracts';
import type { UserRepos } from '@run-planner/db';
import type { Logger } from '../../lib/log';
import type { ActivitySource, BlobStore, HealthSource, SourceError, SyncPage } from './ports';

export const INTERVALS_SYNC_SOURCE = 'intervals_icu';
const INITIAL_ACTIVITY_HISTORY_MS = 12 * 7 * 24 * 60 * 60 * 1_000;
const MAX_PAGES = 32;
const MAX_FIT_BYTES = 10 * 1024 * 1024;

type SyncError = SourceError | 'pagination_limit' | 'internal';

interface ScheduledSyncDeps {
  readonly userId: string;
  readonly store: Pick<UserRepos, 'activities' | 'healthDaily' | 'syncState'>;
  readonly activities: ActivitySource;
  readonly health: HealthSource;
  readonly blobs: BlobStore;
  readonly log: Logger;
}

async function syncPages<T>(
  getPage: (cursor: string | null) => Promise<Result<SyncPage<T>, SourceError>>,
  persist: (item: T) => Promise<Result<void, SyncError>>,
): Promise<Result<void, SyncError>> {
  let cursor: string | null = null;
  const seen = new Set<string>();
  for (let i = 0; i < MAX_PAGES; i++) {
    const page = await getPage(cursor);
    if (!page.ok) return page;
    const next = page.value.nextCursor;
    if (next !== null && seen.has(next)) return err('invalid_response');
    for (const item of page.value.items) {
      const written = await persist(item);
      if (!written.ok) return written;
    }
    if (next === null) return ok(undefined);
    seen.add(next);
    cursor = next;
  }
  return err('pagination_limit');
}

/** Handler theo từng người dùng. Composition root sẽ cấp repo, adapter và kho FIT cùng phạm vi. */
export function createScheduledSync({
  userId,
  store,
  activities,
  health,
  blobs,
  log,
}: ScheduledSyncDeps) {
  async function run(scheduledTime: number): Promise<Result<void, SyncError>> {
    const through = new Date(scheduledTime).toISOString();
    const previous = await store.syncState.get(INTERVALS_SYNC_SOURCE);
    const lastSyncedAt = previous?.lastSyncedAt ?? null;
    if (lastSyncedAt !== null && lastSyncedAt >= through) return ok(undefined);

    const window = { through, lastSyncedAt };
    const from =
      lastSyncedAt ?? new Date(scheduledTime - INITIAL_ACTIVITY_HISTORY_MS).toISOString();
    const activityResult = await syncPages(
      (cursor) => activities.listActivities({ ...window, from }, cursor),
      async ({ hasOriginalFit, ...activity }) => {
        let fitObjectKey = hasOriginalFit
          ? await store.activities.getFitObjectKey(activity.source, activity.sourceActivityId)
          : null;
        if (hasOriginalFit && fitObjectKey === null) {
          const fit = await activities.downloadFit(activity.sourceActivityId);
          if (!fit.ok) return fit;
          if (fit.value.byteLength > MAX_FIT_BYTES) return err('fit_too_large');
          fitObjectKey = `fit/${encodeURIComponent(userId)}/${INTERVALS_SYNC_SOURCE}/${encodeURIComponent(activity.sourceActivityId)}.fit`;
          await blobs.putIfAbsent(fitObjectKey, fit.value);
        }
        await store.activities.importFromSync({ ...activity, fitObjectKey });
        return ok(undefined);
      },
    );
    if (!activityResult.ok) return activityResult;

    const healthResult = await syncPages(
      (cursor) => health.listHealth(window, cursor),
      async (day) => {
        await store.healthDaily.mergeFromSync(day, through);
        return ok(undefined);
      },
    );
    if (!healthResult.ok) return healthResult;

    await store.syncState.advance(INTERVALS_SYNC_SOURCE, through);
    return ok(undefined);
  }

  return async (scheduledTime: number): Promise<Result<void, SyncError>> => {
    let result: Result<void, SyncError>;
    try {
      result = await run(scheduledTime);
    } catch {
      // Lỗi DB hoặc kho file có thể chứa dữ liệu của nguồn trong message/cause.
      result = err('internal');
    }
    if (!result.ok) {
      log.warn('sync_failed', { source: INTERVALS_SYNC_SOURCE, code: result.error });
    }
    return result;
  };
}
