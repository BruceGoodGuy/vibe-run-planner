import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'unit',
          environment: 'node',
          include: ['packages/*/src/**/*.test.{ts,tsx}'],
          // packages/ui chạy trong project `ui` (jsdom).
          exclude: ['**/*.golden.test.ts', '**/node_modules/**', 'packages/ui/**'],
        },
      },
      {
        test: {
          name: 'ui',
          environment: 'jsdom',
          include: ['packages/ui/src/**/*.test.{ts,tsx}'],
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
      './apps/app/vitest.config.ts',
    ],
  },
});
