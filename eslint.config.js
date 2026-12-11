// @ts-check
import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import globals from 'globals';
import tseslint from 'typescript-eslint';
import { builtinModules } from 'node:module';

/** Cấm dangerouslySetInnerHTML (XSS). Mọi khối no-restricted-syntax phải gộp mảng này, vì khối sau ghi đè khối trước. */
const noDangerousHtml = [
  {
    selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']",
    message: 'Không dùng dangerouslySetInnerHTML (XSS). Xem docs/SECURITY.md.',
  },
  {
    selector: "Property[key.name='dangerouslySetInnerHTML']",
    message: 'Không dùng dangerouslySetInnerHTML (XSS). Xem docs/SECURITY.md.',
  },
];

/**
 * Cấm màu viết thẳng trong code giao diện: mọi màu đi qua token (packages/ui/src/styles/tokens.css).
 * Bắt #hex, rgb()/hsl()/oklch(), class Tailwind tuỳ ý `-[#...]` và modifier độ mờ `bg-white/15`.
 */
const colorPattern = String.raw`/#[0-9a-fA-F]{3,8}\b|\b(rgba?|hsla?|oklch|oklab|lab|lch|hwb|color-mix)\(|-\[#|\b(bg|text|border|fill|stroke|ring|outline|from|via|to|shadow|decoration|accent|caret|divide|placeholder)-[a-z0-9-]+\/\d/`;
const noRawColors = [
  {
    selector: `Literal[value=${colorPattern}]`,
    message: 'Không viết màu trực tiếp. Dùng class token trong packages/ui/src/styles/tokens.css.',
  },
  {
    selector: `TemplateElement[value.raw=${colorPattern}]`,
    message: 'Không viết màu trực tiếp. Dùng class token trong packages/ui/src/styles/tokens.css.',
  },
];

export default tseslint.config(
  {
    ignores: [
      'design/**', // màn mẫu để tham khảo, không phải code app
      '.claude/**',
      '.codex/**', // harness của Codex (Penn), giống .claude/
      '.agents/**',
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
          allowDefaultProject: [
            'eslint.config.js',
            '.dependency-cruiser.cjs',
            'packages/db/drizzle.config.ts',
          ],
        },
        tsconfigRootDir: import.meta.dirname,
      },
    },
    linterOptions: { reportUnusedDisableDirectives: 'error' },
    rules: {
      'no-restricted-syntax': ['error', ...noDangerousHtml],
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
    files: ['**/*.cjs', 'scripts/**', 'packages/*/scripts/**'],
    languageOptions: { globals: globals.node, sourceType: 'commonjs' },
  },
  {
    // File CommonJS bắt buộc dùng require().
    files: ['**/*.cjs'],
    rules: { '@typescript-eslint/no-require-imports': 'off' },
  },
  {
    files: ['apps/app/src/web/**/*.{ts,tsx}', 'packages/ui/src/**/*.{ts,tsx}'],
    languageOptions: { globals: globals.browser },
    plugins: { 'react-hooks': reactHooks, 'react-refresh': reactRefresh },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': ['error', { allowConstantExport: true }],
    },
  },
  {
    // Màu chỉ đến từ token (T02, docs/DESIGN.md §1). File test được so sánh với hex thật.
    files: ['apps/app/src/web/**/*.{ts,tsx}', 'packages/ui/src/**/*.{ts,tsx}'],
    ignores: ['**/*.test.{ts,tsx}'],
    rules: {
      'no-restricted-syntax': ['error', ...noDangerousHtml, ...noRawColors],
    },
  },
  {
    // Tầng dữ liệu (T08): mọi truy vấn qua query builder của Drizzle (tham số hoá), không SQL thô.
    files: ['packages/db/**/*.ts'],
    rules: {
      'no-restricted-properties': [
        'error',
        { object: 'sql', property: 'raw', message: 'Không ghép SQL thô; dùng query builder.' },
        { object: 'db', property: 'run', message: 'Không chạy SQL thô; dùng query builder.' },
        { object: 'db', property: 'all', message: 'Không chạy SQL thô; dùng query builder.' },
        { object: 'db', property: 'get', message: 'Không chạy SQL thô; dùng query builder.' },
        { object: 'db', property: 'values', message: 'Không chạy SQL thô; dùng query builder.' },
        { property: '$client', message: 'Không vòng qua Drizzle xuống D1 thô.' },
      ],
      'no-restricted-syntax': [
        'error',
        ...noDangerousHtml,
        {
          // Bắt cả `sql` bị đổi tên khi import (`import { sql as s }`).
          selector: "ImportSpecifier[imported.name='sql'][local.name!='sql']",
          message: 'Không đổi tên `sql` khi import: luật cấm `sql.raw` dựa vào tên này.',
        },
      ],
    },
  },
  {
    // Worker chỉ chạm D1 qua `createRepos` (lọc theo userId), không gọi D1 thô (soát T08, L2).
    files: ['apps/app/src/worker/**/*.ts'],
    ignores: ['**/*.test.ts', 'apps/app/src/worker/testing/**'],
    rules: {
      'no-restricted-syntax': [
        'error',
        ...noDangerousHtml,
        {
          selector: 'CallExpression[callee.property.name=/^(prepare|exec|batch|dump)$/]',
          message: 'Không gọi D1 thô trong worker; dùng repository của @run-planner/db.',
        },
      ],
    },
  },
  {
    // Domain không có I/O, kể cả file test (AGENTS.md luật 4; T36). Fixture là file `.ts` có kiểu
    // trong package, không đọc `docs/` (docs/TESTING.md).
    files: ['packages/domain/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex: `^(node:|(${builtinModules.filter((m) => !m.startsWith('_')).join('|')})(/|$))`,
              message:
                'Domain (cả test) không dùng module Node. Sinh dữ liệu thành file .ts trong package.',
            },
          ],
        },
      ],
      '@typescript-eslint/triple-slash-reference': [
        'error',
        { types: 'never', path: 'never', lib: 'never' },
      ],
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
