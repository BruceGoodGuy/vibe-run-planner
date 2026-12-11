import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'unit',
          environment: 'node',
          // apps/app/build: plugin Vite chạy trên Node lúc build (T49).
          include: ['packages/*/src/**/*.test.{ts,tsx}', 'apps/app/build/**/*.test.ts'],
          // packages/ui chạy trong project `ui` (jsdom).
          exclude: ['**/*.golden.test.ts', '**/node_modules/**', 'packages/ui/**'],
        },
      },
      {
        test: {
          name: 'ui',
          environment: 'jsdom',
          include: ['packages/ui/src/**/*.test.{ts,tsx}', 'apps/app/src/web/**/*.test.{ts,tsx}'],
          setupFiles: ['packages/ui/src/test-setup.ts'],
        },
      },
      {
        test: {
          name: 'golden',
          environment: 'node',
          include: ['packages/*/src/**/*.golden.test.ts'],
        },
      },
      {
        test: {
          // Script công cụ và hook của harness (T34).
          name: 'scripts',
          environment: 'node',
          include: ['scripts/**/*.test.mjs'],
          // Bỏ GIT_* mà hook git đặt cho vitest, để test không ghi vào repo thật (T48).
          setupFiles: ['scripts/harness/test-setup.mjs'],
        },
      },
      './apps/app/vitest.config.ts',
    ],
  },
});
