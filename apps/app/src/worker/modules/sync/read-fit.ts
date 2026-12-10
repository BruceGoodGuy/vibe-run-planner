import { err, ok, type Result } from '@run-planner/contracts';
import type { FitDownload } from './ports';

const MAX_FIT_BYTES = 10 * 1024 * 1024;
type FitReadError = 'fit_too_large' | 'invalid_response' | 'network';

export async function readFit({
  body,
  contentLength,
}: FitDownload): Promise<Result<Uint8Array, FitReadError>> {
  if (body === null) return err('invalid_response');
  const reader = body.getReader();
  let bytes = new Uint8Array(0);
  let size = 0;
  try {
    if (
      contentLength !== null &&
      /^\d+$/u.test(contentLength) &&
      Number(contentLength) > MAX_FIT_BYTES
    ) {
      // Nguồn có thể chờ một nhánh stream khác khi hủy.
      void reader.cancel().catch(() => undefined);
      return err('fit_too_large');
    }
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      const nextSize = size + value.byteLength;
      if (nextSize > MAX_FIT_BYTES) {
        void reader.cancel().catch(() => undefined);
        return err('fit_too_large');
      }
      if (nextSize > bytes.byteLength) {
        const enlarged = new Uint8Array(
          Math.min(MAX_FIT_BYTES, Math.max(nextSize, bytes.byteLength * 2)),
        );
        enlarged.set(bytes);
        bytes = enlarged;
      }
      bytes.set(value, size);
      size = nextSize;
    }
  } catch {
    return err('network');
  } finally {
    reader.releaseLock();
  }

  if (size === 0) return err('invalid_response');
  return ok(bytes.subarray(0, size));
}
