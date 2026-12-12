import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Plugin } from 'vite';

const ENTRY = 'src/web/pwa/sw.ts';
const OUTPUT = 'sw.js';
const PLACEHOLDER = '__RP_SW_BUILD__';

/** File public cần có khi mở app offline lần đầu (font và icon khác cache dần khi dùng). */
const PUBLIC_PRECACHE = ['/manifest.webmanifest', '/pwa/run-planner.svg', '/theme-init.js'];
/**
 * Header của shell (CSP...) nằm trong response đã precache. Đưa nguồn của chúng vào phiên bản để
 * bản deploy chỉ đổi header cũng làm trình duyệt cài lại shell.
 */
const HEADER_SOURCES = ['src/worker/middleware/security-headers.ts'];

/**
 * Build service worker viết tay thành `/sw.js` (T03, thay `vite-plugin-pwa`/Workbox bị trust
 * policy của pnpm chặn). Chỉ chạy cho môi trường `client` khi build.
 *
 * - Precache: `index.html` (lưu dưới khoá `/`), mọi JS/CSS/asset của bản build và `PUBLIC_PRECACHE`.
 * - Phiên bản: SHA-256 của danh sách file và nội dung, nên mỗi bản build khác nhau có tên cache
 *   khác nhau và trình duyệt thấy `sw.js` đổi byte.
 */
export function serviceWorker(): Plugin {
  let publicDir = '';
  let root = '';
  return {
    name: 'run-planner:service-worker',
    apply: 'build',
    applyToEnvironment: (environment) => environment.name === 'client',
    configResolved(config) {
      publicDir = config.publicDir;
      root = config.root;
    },
    buildStart() {
      this.emitFile({ type: 'chunk', id: ENTRY, fileName: OUTPUT });
    },
    // `post`: Vite thêm index.html vào bundle trong generateBundle của nó.
    generateBundle: {
      order: 'post',
      handler(_options, bundle) {
        const sw = bundle[OUTPUT];
        if (sw?.type !== 'chunk') this.error(`Không thấy ${OUTPUT} trong bản build`);
        if (sw.imports.length > 0 || sw.dynamicImports.length > 0) {
          this.error(
            `${OUTPUT} không được import chunk khác (${[...sw.imports, ...sw.dynamicImports].join(', ')}). ` +
              'Code app không được import module của service worker.',
          );
        }

        const hash = createHash('sha256');
        const precache: string[] = [];
        for (const [fileName, file] of Object.entries(bundle).sort(([a], [b]) =>
          a.localeCompare(b),
        )) {
          // File ẩn (`.assetsignore` của Cloudflare) không được phục vụ; `.map` không cần offline.
          if (
            fileName === OUTPUT ||
            fileName.split('/').some((part) => part.startsWith('.')) ||
            fileName.endsWith('.map')
          )
            continue;
          precache.push(fileName === 'index.html' ? '/' : `/${fileName}`);
          hash.update(fileName).update(file.type === 'chunk' ? file.code : file.source);
        }
        precache.push(...PUBLIC_PRECACHE);
        for (const path of PUBLIC_PRECACHE) {
          hash.update(path).update(readFileSync(join(publicDir, path.slice(1))));
        }
        for (const path of HEADER_SOURCES) hash.update(path).update(readFileSync(join(root, path)));
        if (!precache.includes('/')) this.error('Bản build không có index.html để precache');

        const build = { version: hash.digest('hex').slice(0, 16), precache };
        const parts = sw.code.split(PLACEHOLDER);
        if (parts.length !== 2) {
          this.error(`${OUTPUT} cần đúng một chỗ ${PLACEHOLDER}, thấy ${parts.length - 1}`);
        }
        sw.code = parts.join(`(${JSON.stringify(build)})`);
      },
    },
  };
}
