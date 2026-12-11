import { rmSync } from 'node:fs';
import { join } from 'node:path';
import type { Plugin } from 'vite';

/** Tên file plugin Cloudflare chép biến local vào bundle Worker để `vite preview` đọc lại. */
export const DEV_VARS_FILE = '.dev.vars';

/**
 * Có xoá bản chép không. Giữ khi build cho e2e (`CLOUDFLARE_ENV=test`): `vite preview` cần các
 * giá trị test trong đó. Mọi bản build khác (production, `pnpm check:build`, deploy) đều xoá.
 */
export function shouldStripDevVars(cloudflareEnv: string | undefined): boolean {
  return cloudflareEnv !== 'test';
}

/**
 * Xoá `.dev.vars` mà `@cloudflare/vite-plugin` ghi vào bundle Worker khi build (T49), để thư mục
 * `dist/` không mang secret local. `scripts/assert-build-security.cjs` kiểm lại sau build.
 */
export function stripDevVars(): Plugin {
  return {
    name: 'run-planner:strip-dev-vars',
    apply: 'build',
    applyToEnvironment: (environment) => environment.name !== 'client',
    // writeBundle chạy sau mọi generateBundle (nơi plugin Cloudflare emit file) và sau khi ghi đĩa.
    writeBundle(options) {
      if (!options.dir || !shouldStripDevVars(process.env.CLOUDFLARE_ENV)) return;
      rmSync(join(options.dir, DEV_VARS_FILE), { force: true });
    },
  };
}
