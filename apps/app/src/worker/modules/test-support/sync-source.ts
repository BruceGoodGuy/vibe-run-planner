import { ok } from '@run-planner/contracts';
import type { ActivitySource, BlobStore, HealthSource } from '../sync';

/** Nguồn đồng bộ giả cho e2e (T62): không có activity hay số đo mới, luôn thành công. */
export const testSyncSource: ActivitySource & HealthSource = {
  listActivities: () => Promise.resolve(ok({ items: [], nextCursor: null })),
  downloadFit: () => Promise.resolve(ok({ body: null, contentLength: null })),
  listHealth: () => Promise.resolve(ok({ items: [], nextCursor: null })),
};

/** App chưa có kho file FIT; adapter thật trả `hasOriginalFit: false` nên không ghi gì. */
export const noBlobStore: BlobStore = { putIfAbsent: () => Promise.resolve() };
