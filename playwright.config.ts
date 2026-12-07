import { defineConfig, devices } from '@playwright/test';

/** Bản build production (CSP thật, không có HMR) cho e2e/security/*. Xem docs/TESTING.md. */
export const PREVIEW_URL = 'http://localhost:4173';

// Worker chạy với khối env.test của cấu hình Cloudflare (ENV=test, bật /api/__test__/*).
// Trên máy có apps/app/.dev.vars thì cần thêm apps/app/.dev.vars.test (bootstrap.sh tạo),
// vì file đó được ưu tiên hơn vars của env.test.
const testEnv = { CLOUDFLARE_ENV: 'test' };

// Thiết bị chính: iPhone 14 Pro Max (430 × 932, WebKit). Xem docs/TESTING.md.
export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0, // không dùng retry để che test chập chờn
  reporter: process.env.CI
    ? [['github'], ['html', { open: 'never' }]]
    : [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: 'http://localhost:5173',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    locale: 'vi-VN',
    timezoneId: 'Asia/Ho_Chi_Minh',
  },
  projects: [
    {
      name: 'iphone-14-pro-max',
      use: { ...devices['iPhone 14 Pro Max'] }, // WebKit, 430×932, DPR 3, touch
    },
    {
      name: 'desktop',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 900 } },
    },
  ],
  webServer: [
    {
      command: 'pnpm dev',
      url: 'http://localhost:5173/api/health',
      reuseExistingServer: !process.env.CI,
      env: testEnv,
      timeout: 120_000,
    },
    {
      command:
        'pnpm --filter @run-planner/app build && pnpm --filter @run-planner/app exec vite preview --port 4173 --strictPort',
      url: `${PREVIEW_URL}/api/health`,
      reuseExistingServer: !process.env.CI,
      env: testEnv,
      timeout: 180_000,
    },
  ],
});
