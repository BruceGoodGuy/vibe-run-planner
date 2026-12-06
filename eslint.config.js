// @ts-check
import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      'design/**', // màn mẫu để tham khảo, không phải code app
      '.claude/**',
      '**/dist/**',
      '**/.wrangler/**',
      '**/node_modules/**',
      '**/worker-configuration.d.ts',
      'playwright-report/**',
      'test-results/**',
      'coverage/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommendedTypeChecked,
  {
    languageOptions: {
      parserOptions: {
        projectService: {
          allowDefaultProject: ['eslint.config.js', '.dependency-cruiser.cjs'],
        },
        tsconfigRootDir: import.meta.dirname,
      },
    },
    linterOptions: { reportUnusedDisableDirectives: 'error' },
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']",
          message: 'Không dùng dangerouslySetInnerHTML (XSS). Xem docs/SECURITY.md.',
        },
        {
          selector: "Property[key.name='dangerouslySetInnerHTML']",
          message: 'Không dùng dangerouslySetInnerHTML (XSS). Xem docs/SECURITY.md.',
        },
      ],
      'no-eval': 'error',
      'no-implied-eval': 'off',
      '@typescript-eslint/no-implied-eval': 'error',
      'no-new-func': 'error',
    },
  },
  {
    files: ['**/*.{js,cjs,mjs}'],
    ...tseslint.configs.disableTypeChecked,
  },
  {
    files: ['**/*.cjs', 'scripts/**'],
    languageOptions: { globals: globals.node, sourceType: 'commonjs' },
  },
  {
    files: ['apps/app/src/web/**/*.{ts,tsx}'],
    languageOptions: { globals: globals.browser },
    plugins: { 'react-hooks': reactHooks, 'react-refresh': reactRefresh },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': ['error', { allowConstantExport: true }],
    },
  },
  {
    // Domain phải tất định (CLAUDE.md luật 4, .semgrep/run-planner.yml).
    files: ['packages/domain/**/*.ts'],
    ignores: ['**/*.test.ts'],
    rules: {
      'no-restricted-properties': [
        'error',
        { object: 'Math', property: 'random', message: 'Domain phải tất định.' },
        { object: 'Date', property: 'now', message: 'Truyền thời gian qua tham số.' },
        { object: 'crypto', property: 'randomUUID', message: 'Truyền IdGenerator qua tham số.' },
        { object: 'performance', property: 'now', message: 'Truyền thời gian qua tham số.' },
        { object: 'globalThis', property: 'fetch', message: 'Domain không có I/O.' },
        { object: 'self', property: 'fetch', message: 'Domain không có I/O.' },
      ],
      'no-restricted-globals': [
        'error',
        { name: 'fetch', message: 'Domain không có I/O.' },
        { name: 'crypto', message: 'Domain không dùng crypto; truyền qua tham số.' },
      ],
      'no-restricted-syntax': [
        'error',
        {
          selector: "NewExpression[callee.name='Date'][arguments.length=0]",
          message: 'new Date() không tham số phụ thuộc giờ chạy. Truyền thời gian qua tham số.',
        },
        {
          selector: "CallExpression[callee.name='Date']",
          message: 'Date() trả giờ hiện tại. Truyền thời gian qua tham số.',
        },
        {
          selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']",
          message: 'Không dùng dangerouslySetInnerHTML (XSS).',
        },
        {
          selector: "Property[key.name='dangerouslySetInnerHTML']",
          message: 'Không dùng dangerouslySetInnerHTML (XSS).',
        },
      ],
    },
  },
);
