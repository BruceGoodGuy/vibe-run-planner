import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'unit',
          environment: 'node',
          include: ['packages/*/src/**/*.test.ts'],
          exclude: ['**/*.golden.test.ts', '**/node_modules/**'],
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
