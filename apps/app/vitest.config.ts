import { fileURLToPath } from 'node:url';
import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

const migrationsDir = fileURLToPath(new URL('./migrations', import.meta.url));

// Test integration chạy trong runtime Workers thật (workerd), cấu hình theo wrangler.jsonc.
// D1 local mới cho mỗi lần chạy; migration áp ở setupFiles (T08).
export default defineConfig({
  plugins: [
    cloudflareTest(async () => ({
      wrangler: { configPath: './wrangler.jsonc' },
      miniflare: { bindings: { TEST_MIGRATIONS: await readD1Migrations(migrationsDir) } },
    })),
  ],
  test: {
    name: 'worker',
    // Hàm thuần của web (định dạng, ...) cũng chạy ở đây: workerd có đủ Intl.
    include: ['src/worker/**/*.test.ts', 'src/web/**/*.test.ts'],
    setupFiles: ['./src/worker/testing/apply-migrations.ts'],
  },
});
