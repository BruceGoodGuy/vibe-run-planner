/** Quy tắc phụ thuộc — docs/ARCHITECTURE.md §3. Vi phạm làm `pnpm deps:check` đỏ. */
module.exports = {
  forbidden: [
    {
      name: 'domain-is-pure',
      comment: 'packages/domain chỉ được phụ thuộc packages/contracts và thư viện thuần (zod).',
      severity: 'error',
      from: { path: '^packages/domain/' },
      to: { pathNot: ['^packages/domain/', '^packages/contracts/', '^node_modules/zod/'] },
    },
    {
      name: 'contracts-are-leaf',
      severity: 'error',
      from: { path: '^packages/contracts/' },
      to: { pathNot: ['^packages/contracts/', '^node_modules/zod/'] },
    },
    {
      name: 'adapters-no-domain',
      comment: 'Adapter chỉ chuyển đổi dữ liệu, không chứa nghiệp vụ.',
      severity: 'error',
      from: { path: '^packages/adapters/' },
      to: { path: '^packages/domain/' },
    },
    {
      name: 'web-no-server-code',
      severity: 'error',
      from: { path: '^apps/app/src/web/' },
      to: { path: ['^apps/app/src/worker/', '^packages/db/', '^packages/adapters/'] },
    },
    {
      name: 'module-boundaries',
      comment: 'Module khác chỉ được import qua modules/<tên>/index.ts.',
      severity: 'error',
      from: { path: '^apps/app/src/worker/modules/([^/]+)/' },
      to: {
        path: '^apps/app/src/worker/modules/([^/]+)/(?!index\\.ts$)',
        pathNot: '^apps/app/src/worker/modules/$1/',
      },
    },
    {
      name: 'feature-boundaries',
      severity: 'error',
      from: { path: '^apps/app/src/web/features/([^/]+)/' },
      to: {
        path: '^apps/app/src/web/features/([^/]+)/(?!index\\.tsx?$)',
        pathNot: '^apps/app/src/web/features/$1/',
      },
    },
    { name: 'no-circular', severity: 'error', from: {}, to: { circular: true } },
    {
      name: 'no-test-in-prod',
      severity: 'error',
      from: { pathNot: '\\.(test|spec)\\.tsx?$|^e2e/|^packages/test-fixtures/' },
      to: { path: '^packages/test-fixtures/' },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    tsConfig: { fileName: 'tsconfig.json' },
    tsPreCompilationDeps: true,
    exclude: { path: ['(^|/)dist/', '\\.wrangler/'] },
  },
};
