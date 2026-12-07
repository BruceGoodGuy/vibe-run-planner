import type { AppConfig } from './env';
import type { Logger } from './log';
import type { Session } from './session';

/**
 * Kiểu `Env` của app Hono: binding Cloudflare + biến gắn theo request.
 *
 * Bất biến: `config`, `requestId`, `log` chỉ có SAU middleware `requestContext`, và `config`
 * vắng khi env sai hoặc ENV=test trên host lạ (request bị trả 500 ngay). Middleware gắn sau
 * `requestContext` dùng thẳng được. Code chạy ngoài nó (`securityHeaders`, `onError`) phải
 * coi là có thể thiếu: `c.get('config')?.mode`, `if (c.get('log'))`.
 */
export interface AppEnv {
  Bindings: Env;
  Variables: {
    config: AppConfig;
    requestId: string;
    log: Logger;
    session?: Session;
  };
}
