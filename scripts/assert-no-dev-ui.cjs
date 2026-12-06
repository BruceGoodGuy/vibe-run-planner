// Kiểm bản build không chứa trang soát component /dev/ui (T02). Chạy sau `pnpm build`.
const { readdirSync, readFileSync, statSync } = require('node:fs');
const { join } = require('node:path');

const dist = join(__dirname, '..', 'apps', 'app', 'dist', 'client');
// Chuỗi đánh dấu trong apps/app/src/web/dev/UiGallery.tsx và tên module của trang dev.
const needles = ['rp-dev-ui-gallery', 'UiGallery', '/dev/ui'];

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

let files;
try {
  files = walk(dist).filter((f) => /\.(js|mjs|html|css|map)$/.test(f));
} catch {
  console.error(`Không thấy ${dist}. Chạy "pnpm build" trước.`);
  process.exit(1);
}

const hits = files.flatMap((file) => {
  const text = readFileSync(file, 'utf8');
  return needles.filter((n) => text.includes(n)).map((n) => `${file}: "${n}"`);
});

if (hits.length > 0) {
  console.error('Trang /dev/ui lọt vào bản build:\n' + hits.join('\n'));
  process.exit(1);
}
console.log(`OK: ${files.length} file trong dist/client không chứa trang /dev/ui.`);
