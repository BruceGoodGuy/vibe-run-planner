import type { AppConfig } from './env';
import type { Logger } from './log';
import type { Session } from './session';

/** Kiểu `Env` của app Hono: binding Cloudflare + biến gắn theo request. */
export interface AppEnv {
  Bindings: Env;
  Variables: {
    config: AppConfig;
    requestId: string;
    log: Logger;
    session?: Session;
  };
}
