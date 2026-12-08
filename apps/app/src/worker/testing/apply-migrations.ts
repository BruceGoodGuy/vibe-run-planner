// Chỉ dùng trong test (setupFiles của project `worker`): áp migration vào D1 local trước mỗi file.
// applyD1Migrations bỏ qua migration đã áp, nên chạy lại an toàn.
import { applyD1Migrations, type D1Migration } from 'cloudflare:test';
import { env } from 'cloudflare:workers';

// TEST_MIGRATIONS do vitest.config.ts thêm (readD1Migrations), không có trong wrangler.jsonc.
const { TEST_MIGRATIONS } = env as unknown as { TEST_MIGRATIONS: D1Migration[] };
await applyD1Migrations(env.DB, TEST_MIGRATIONS);
