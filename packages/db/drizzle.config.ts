import { defineConfig } from 'drizzle-kit';

// `pnpm --filter @run-planner/db db:generate` sinh migration vào apps/app/migrations (wrangler đọc
// thư mục này; CI áp trước khi deploy). Không sửa migration đã commit (ARCHITECTURE §5).
export default defineConfig({
  dialect: 'sqlite',
  schema: './src/schema/index.ts',
  out: '../../apps/app/migrations',
});
