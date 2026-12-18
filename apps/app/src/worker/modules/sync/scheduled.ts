import {
  err,
  ok,
  SourceActivitySchema,
  SyncedHealthDaySchema,
  SyncPageSchema,
  SyncStatusSchema,
  type ActivityRoute,
  type Result,
} from '@run-planner/contracts';
import type { Logger } from '../../lib/log';
import {
  INTERVALS_SYNC_SOURCE,
  type ActivitySource,
  type BlobStore,
  type HealthSource,
  type SourceError,
  type SyncPage,
  type SyncStore,
} from './ports';
import { readFit } from './read-fit';

const INITIAL_ACTIVITY_HISTORY_MS = 12 * 7 * 24 * 60 * 60 * 1_000;
const MAX_PAGES = 32;
const ACTIVITY_SOURCE = 'garmin';

type SyncError = SourceError | 'pagination_limit' | 'internal';

interface ScheduledSyncDeps {
  readonly userId: string;
  readonly stores: { forUser(userId: string): SyncStore };
  readonly activities: ActivitySource;
  readonly health: HealthSource;
  readonly blobs: BlobStore;
  readonly log: Logger;
  /** T67: dựng đường chạy đã cắt và rút gọn từ file FIT. Không có thì bỏ qua đường chạy. */
  readonly routeFromFit?: (bytes: Uint8Array) => ActivityRoute | null;
}

async function syncPages(
  getPage: (cursor: string | null) => Promise<Result<SyncPage<unknown>, SourceError>>,
  persist: (item: unknown) => Promise<Result<void, SyncError>>,
): Promise<Result<void, SyncError>> {
  let cursor: string | null = null;
  const seen = new Set<string>();
  for (let i = 0; i < MAX_PAGES; i++) {
    const page = await getPage(cursor);
    if (!page.ok) return page;
    const parsed = SyncPageSchema.safeParse(page.value);
    if (!parsed.success) return err('invalid_response');
    const { items, nextCursor: next } = parsed.data;
    if (next !== null && seen.has(next)) return err('invalid_response');
    for (const item of items) {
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
  stores,
  activities,
  health,
  blobs,
  log,
  routeFromFit,
}: ScheduledSyncDeps) {
  function reportActivityError(code: 'invalid_response' | 'fit_too_large'): void {
    log.warn('sync_activity_failed', { source: INTERVALS_SYNC_SOURCE, code });
  }

  async function run(scheduledTime: number): Promise<Result<void, SyncError>> {
    const store = stores.forUser(userId);
    const through = new Date(scheduledTime).toISOString();
    const previous = await store.syncState.get(INTERVALS_SYNC_SOURCE);
    const checkpoint = SyncStatusSchema.safeParse({
      source: INTERVALS_SYNC_SOURCE,
      lastSyncedAt: previous?.lastSyncedAt ?? null,
      lastError: null,
    });
    if (!checkpoint.success) return err('internal');
    const { lastSyncedAt } = checkpoint.data;
    if (lastSyncedAt !== null && lastSyncedAt >= through) return ok(undefined);

    const window = { through, lastSyncedAt };
    const from =
      lastSyncedAt ?? new Date(scheduledTime - INITIAL_ACTIVITY_HISTORY_MS).toISOString();
    const activityResult = await syncPages(
      (cursor) => activities.listActivities({ ...window, from }, cursor),
      async (item) => {
        const parsed = SourceActivitySchema.safeParse(item);
        if (!parsed.success) {
          reportActivityError('invalid_response');
          return ok(undefined);
        }
        const { hasOriginalFit, ...activity } = parsed.data;
        let fitObjectKey = hasOriginalFit
          ? await store.activities.getFitObjectKey(ACTIVITY_SOURCE, activity.sourceActivityId)
          : null;
        let route: ActivityRoute | null = null;
        if (hasOriginalFit && fitObjectKey === null) {
          const download = await activities.downloadFit(activity.sourceActivityId);
          const fit = download.ok ? await readFit(download.value) : download;
          if (fit.ok) {
            fitObjectKey = `fit/${encodeURIComponent(userId)}/${INTERVALS_SYNC_SOURCE}/${encodeURIComponent(activity.sourceActivityId)}.fit`;
            await blobs.putIfAbsent(fitObjectKey, fit.value);
            route = routeFromFit?.(fit.value) ?? null;
          } else {
            if (fit.error !== 'invalid_response' && fit.error !== 'fit_too_large') return fit;
            reportActivityError(fit.error);
          }
        }
        await store.activities.importFromSync({
          ...activity,
          source: ACTIVITY_SOURCE,
          fitObjectKey,
          route,
        });
        return ok(undefined);
      },
    );
    if (!activityResult.ok) return activityResult;

    const healthResult = await syncPages(
      (cursor) => health.listHealth(window, cursor),
      async (item) => {
        const day = SyncedHealthDaySchema.safeParse(item);
        if (!day.success) return err('invalid_response');
        await store.healthDaily.mergeFromSync(day.data, through);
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
      // Lưu mã lỗi cho mục Kết nối (T62). Ghi lỗi hỏng thì chỉ log, không che lỗi gốc.
      await stores
        .forUser(userId)
        .syncState.fail(INTERVALS_SYNC_SOURCE, result.error, new Date(scheduledTime).toISOString())
        .catch(() => log.warn('sync_error_save_failed', { source: INTERVALS_SYNC_SOURCE }));
    }
    return result;
  };
}
