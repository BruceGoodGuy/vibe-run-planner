import { defineConfig, devices } from '@playwright/test';
import { PREVIEW_URL } from './e2e/helpers/urls';

// Worker chạy với khối env.test của cấu hình Cloudflare (ENV=test, bật /api/__test__/*).
// Trên máy có apps/app/.dev.vars thì cần thêm apps/app/.dev.vars.test (bootstrap.sh tạo),
// vì file đó được ưu tiên hơn vars của env.test.
const testEnv = { CLOUDFLARE_ENV: 'test' };

// D1 local của env.test phải có bảng trước khi Worker chạy (T08, T06). Bản preview dùng thư mục
// state riêng (vite.config.ts) nên áp migration vào đó.
const migrate = (persistTo?: string) =>
  `pnpm --filter @run-planner/app exec wrangler d1 migrations apply DB --local --env test${
    persistTo ? ` --persist-to ${persistTo}` : ''
  }`;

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
      // Thiết lập lần đầu cần DB test chưa có người dùng: chạy trước, một mình (T06). Chromium vì
      // cần passkey ảo (CDP WebAuthn); WebKit không có.
      name: 'auth-setup',
      testMatch: /auth-setup\.spec\.ts$/,
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 900 } },
    },
    {
      name: 'iphone-14-pro-max',
      testIgnore: /auth-setup\.spec\.ts$/,
      dependencies: ['auth-setup'],
      use: { ...devices['iPhone 14 Pro Max'] }, // WebKit, 430×932, DPR 3, touch
    },
    {
      name: 'desktop',
      testIgnore: /auth-setup\.spec\.ts$/,
      dependencies: ['auth-setup'],
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 900 } },
    },
  ],
  webServer: [
    {
      command: `${migrate()} && pnpm dev`,
      url: 'http://localhost:5173/api/health',
      reuseExistingServer: !process.env.CI,
      env: testEnv,
      timeout: 120_000,
    },
    {
      command: `${migrate('.wrangler/state-preview')} && pnpm --filter @run-planner/app build && pnpm --filter @run-planner/app exec vite preview --port 4173 --strictPort`,
      url: `${PREVIEW_URL}/api/health`,
      reuseExistingServer: !process.env.CI,
      env: testEnv,
      timeout: 180_000,
    },
  ],
});
