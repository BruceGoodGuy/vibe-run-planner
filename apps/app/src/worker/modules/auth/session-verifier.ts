import { SessionCookieValueSchema, err, ok } from '@run-planner/contracts';
import type { SessionVerifier } from '../../lib/session';
import { sha256Hex } from './crypto';
import { SESSION_TOUCH_INTERVAL_MS } from './policy';
import type { AuthStore, Clock } from './ports';

/**
 * Xác minh cookie phiên bằng D1. Sai định dạng thì từ chối ngay, không chạm DB (soát T05).
 * Phiên thu hồi hoặc hết hạn bị lọc ngay trong truy vấn nên API trả 401 ngay request kế tiếp.
 */
export function d1SessionVerifier(store: AuthStore, clock: Clock): SessionVerifier {
  return {
    async verify(raw) {
      if (!SessionCookieValueSchema.safeParse(raw).success) return err('invalid');
      const idHash = await sha256Hex(raw);
      const session = await store.lookup.findActiveSession(idHash);
      if (!session) return err('invalid');
      if (clock.nowMs() - Date.parse(session.lastSeenAt) >= SESSION_TOUCH_INTERVAL_MS) {
        await store.forUser(session.userId).sessions.touch(idHash);
      }
      return ok({ idHash, userId: session.userId });
    },
  };
}
