import {
  ActivityDetailSchema,
  err,
  ok,
  type ActivityDetail,
  type FitDecodeError,
  type Result,
} from '@run-planner/contracts';
import { buildActivityDetail } from '@run-planner/domain';
import type { Logger } from '../../lib/log';
import type { FitDecoder } from './ports';

export type ActivityDetailError = FitDecodeError | 'detail_invalid';

interface ActivityDetailDeps {
  readonly fit: FitDecoder;
  readonly log: Logger;
}

/**
 * Từ byte FIT gốc (đã qua `readFit`, T09) ra lap, split km và rep (T10, spec §11.2).
 * Log chỉ ghi mã lỗi và kích thước file, không ghi nội dung hay số sức khoẻ (ARCHITECTURE §6).
 */
export function createActivityDetailReader({ fit, log }: ActivityDetailDeps) {
  return {
    read(bytes: Uint8Array): Result<ActivityDetail, ActivityDetailError> {
      const decoded = fit.decode(bytes);
      if (!decoded.ok) {
        log.warn('fit_rejected', { code: decoded.error, bytes: bytes.byteLength });
        return decoded;
      }
      const parsed = ActivityDetailSchema.safeParse(buildActivityDetail(decoded.value));
      if (!parsed.success) {
        log.error('activity_detail_invalid');
        return err('detail_invalid');
      }
      return ok(parsed.data);
    },
  };
}
