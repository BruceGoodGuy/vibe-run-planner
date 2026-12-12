/** Quy tắc phụ thuộc — docs/ARCHITECTURE.md §3. Vi phạm làm `pnpm deps:check` đỏ. */
module.exports = {
  forbidden: [
    {
      name: 'domain-is-pure',
      comment: 'packages/domain chỉ được phụ thuộc packages/contracts và thư viện thuần (zod).',
      severity: 'error',
      // File test có danh sách phụ thuộc riêng trong domain-tests-restricted.
      from: { path: '^packages/domain/', pathNot: '\\.(test|spec)\\.tsx?$' },
      // pnpm resolve symlink ra node_modules/.pnpm/zod@x/node_modules/zod/ nên không neo ^.
      to: { pathNot: ['^packages/domain/', '^packages/contracts/', '(^|/)node_modules/zod/'] },
    },
    {
      name: 'domain-tests-restricted',
      severity: 'error',
      from: { path: '^packages/domain/.*\\.(test|spec)\\.tsx?$' },
      to: {
        pathNot: [
          '^packages/domain/',
          '^packages/contracts/',
          '^packages/test-fixtures/',
          '(^|/)node_modules/(vitest|fast-check)/',
        ],
      },
    },
    {
      name: 'contracts-are-leaf',
      severity: 'error',
      from: { path: '^packages/contracts/', pathNot: '\\.(test|spec)\\.ts$' },
      to: { pathNot: ['^packages/contracts/', '(^|/)node_modules/zod/'] },
    },
    {
      name: 'db-is-data-only',
      comment:
        'Tầng dữ liệu (T08) chỉ dùng contracts, drizzle, zod: không nghiệp vụ, không gọi worker.',
      severity: 'error',
      from: {
        path: '^packages/db/',
        pathNot: ['\\.(test|spec)\\.ts$', '^packages/db/drizzle\\.config\\.ts$'],
      },
      to: {
        pathNot: [
          '^packages/db/',
          '^packages/contracts/',
          '(^|/)node_modules/zod/',
          '(^|/)node_modules/drizzle-orm/',
        ],
      },
    },
    {
      name: 'only-db-uses-drizzle',
      comment: 'Mọi truy vấn qua repository của packages/db (ARCHITECTURE §5).',
      severity: 'error',
      from: { pathNot: '^packages/db/' },
      to: { path: '(^|/)node_modules/drizzle-orm/' },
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
    {
      name: 'ui-is-leaf',
      comment: 'packages/ui chỉ phụ thuộc thư viện giao diện đã duyệt.',
      severity: 'error',
      from: { path: '^packages/ui/', pathNot: '\\.(test|spec)\\.tsx?$|/test-setup\\.ts$' },
      to: {
        pathNot: [
          '^packages/ui/',
          '(^|/)node_modules/(react|react-dom|tailwindcss)/',
          '(^|/)node_modules/@types/react(-dom)?/',
          '(^|/)node_modules/(@base-ui/react|react-day-picker|motion|@ncdai/react-wheel-picker)/',
        ],
      },
    },
    {
      name: 'ui-libraries-only-in-ui',
      severity: 'error',
      from: { pathNot: '^packages/ui/' },
      to: {
        path: '(^|(?:^|/)node_modules/)(@base-ui/react|react-day-picker|motion|framer-motion|@ncdai/react-wheel-picker)(/|$)',
      },
    },
    {
      name: 'dev-gallery-isolated',
      comment: 'Trang /dev/ui chỉ được nạp từ main.tsx sau điều kiện import.meta.env.DEV.',
      severity: 'error',
      from: { pathNot: ['^apps/app/src/web/main\\.tsx$', '^apps/app/src/web/dev/'] },
      to: { path: '^apps/app/src/web/dev/' },
    },
    { name: 'no-circular', severity: 'error', from: {}, to: { circular: true } },
    {
      name: 'worker-testing-only-in-tests',
      comment: 'Env giả trong worker/testing chỉ cho test, không được lọt vào code chạy thật.',
      severity: 'error',
      from: { pathNot: ['\\.(test|spec)\\.tsx?$', '^apps/app/src/worker/testing/'] },
      to: { path: '^apps/app/src/worker/testing/' },
    },
    {
      name: 'db-testing-only-in-tests',
      comment:
        '`@run-planner/db/testing` xoá dữ liệu (resetAllUsers): chỉ test và module test-support (chặn thêm lúc chạy bằng ENV=test) được import.',
      severity: 'error',
      from: {
        pathNot: [
          '\\.(test|spec)\\.tsx?$',
          '^apps/app/src/worker/modules/test-support/',
          '^apps/app/src/worker/testing/',
          '^packages/db/',
        ],
      },
      to: { path: '^packages/db/(src|dist)/testing\\.' },
    },
    {
      name: 'fitsdk-only-in-adapters',
      comment:
        'Licence FIT cấm phân phối lại SDK: chỉ packages/adapters (chạy phía Worker) được import, không lọt vào bundle web.',
      severity: 'error',
      from: { pathNot: '^packages/adapters/' },
      to: { path: '(^|/)node_modules/@garmin/fitsdk/' },
    },
    {
      name: 'adapters-testing-only-in-tests',
      comment:
        'File FIT tổng hợp (`@run-planner/adapters/testing`) và công cụ ẩn danh FIT chỉ cho test và script chạy trên máy; kéo theo Encoder của fitsdk.',
      severity: 'error',
      from: {
        pathNot: [
          '\\.(test|spec)\\.tsx?$',
          '^packages/adapters/src/(testing|fit/synthetic-fit|fit/anonymize-fit)\\.ts$',
          '^packages/adapters/scripts/',
        ],
      },
      to: { path: '^packages/adapters/src/(testing|fit/synthetic-fit|fit/anonymize-fit)\\.ts$' },
    },
    {
      name: 'vdot-formula-only-for-generator',
      comment:
        'Code chạy thật tra bảng hằng số; công thức (Math.exp/sqrt) và số liệu VDOT O2 chỉ cho script sinh bảng và test.',
      severity: 'error',
      from: {
        pathNot: ['\\.(test|spec)\\.ts$', '^packages/domain/src/vdot/daniels-gilbert\\.ts$'],
      },
      to: { path: '^packages/domain/src/vdot/(daniels-gilbert|vdot-o2-data)\\.ts$' },
    },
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
    // design/ là màn mẫu để tham khảo, không phải code app.
    exclude: { path: ['(^|/)dist/', '\\.wrangler/', '^design/'] },
    // Resolve package workspace qua trường "exports" (trỏ thẳng vào src/index.ts).
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default', 'types'],
    },
  },
};
