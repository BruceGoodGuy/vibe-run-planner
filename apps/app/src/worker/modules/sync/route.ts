import type { FitDecodeError, FitPosition, Result } from '@run-planner/contracts';
import { buildRoute } from '@run-planner/domain';

/**
 * Đường chạy từ file FIT (T67): giải mã toạ độ rồi để domain cắt 200 m đầu/cuối và rút gọn.
 * Lỗi giải mã thì không có đường chạy; toạ độ gốc không rời hàm này.
 */
export function createRouteReader(
  decode: (bytes: Uint8Array) => Result<{ positions: FitPosition[] }, FitDecodeError>,
) {
  return (bytes: Uint8Array) => {
    const decoded = decode(bytes);
    return decoded.ok ? buildRoute(decoded.value.positions) : null;
  };
}
