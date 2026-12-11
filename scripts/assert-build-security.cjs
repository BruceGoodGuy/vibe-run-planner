// Kiểm bản build trước khi đưa lên production (T05, T49). Chạy sau `pnpm build`.
// - Bản build bằng CLOUDFLARE_ENV=test (e2e) bật /api/__test__/* và nới rate limit: không được lên.
// - Không file biến môi trường local (`.dev.vars*`, `.env*`) nào được nằm trong bản build: plugin
//   Cloudflare chép `.dev.vars` vào bundle Worker cho `vite preview`, plugin `strip-dev-vars` xoá nó.
const { existsSync, readFileSync, readdirSync } = require('node:fs');
const { join, relative } = require('node:path');

const WORKER_DIR = 'vibe_run_planner';
// Không phân biệt hoa thường: runner Linux coi `.ENV` là file khác `.env`.
const SECRET_FILE = /^\.(dev\.vars|env)/i;

/**
 * Vấn đề trong `dir` (đệ quy), đường dẫn tương đối theo `base`: file khớp `SECRET_FILE`, và
 * symlink (Vite không tạo symlink; đi theo thì có thể ra ngoài dist, bỏ qua thì có thể sót file).
 */
function findSecretFiles(dir, base) {
  if (!existsSync(dir)) return [];
  const found = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    const shown = relative(base, path).replaceAll('\\', '/');
    if (SECRET_FILE.test(entry.name)) {
      found.push(`${shown}: file biến môi trường local không được nằm trong bản build`);
    } else if (entry.isSymbolicLink()) {
      found.push(`${shown}: symlink không được nằm trong bản build`);
    } else if (entry.isDirectory()) {
      found.push(...findSecretFiles(path, base));
    }
  }
  return found;
}

/** Danh sách vấn đề của thư mục build `distDir` (`apps/app/dist`); rỗng là an toàn. */
function checkBuildSecurity(distDir) {
  const problems = [];

  const configFile = join(distDir, WORKER_DIR, 'wrangler.json');
  let config;
  try {
    config = JSON.parse(readFileSync(configFile, 'utf8'));
  } catch {
    problems.push(`Không đọc được ${configFile}. Chạy "pnpm build" trước.`);
  }
  if (config) {
    if (config.vars?.ENV !== 'production') {
      problems.push(`vars.ENV là ${JSON.stringify(config.vars?.ENV)}, phải là "production"`);
    }
    if (config.assets?.binding !== 'ASSETS' || config.assets?.run_worker_first !== true) {
      problems.push(
        'assets phải có binding ASSETS và run_worker_first: true (header cho mọi file)',
      );
    }
    const limiters = (config.ratelimits ?? []).map((r) => r.name).sort();
    if (limiters.join(',') !== 'RATE_LIMIT_API,RATE_LIMIT_AUTH') {
      problems.push(`ratelimits phải có RATE_LIMIT_API và RATE_LIMIT_AUTH, đang có: ${limiters}`);
    }
  }

  problems.push(...findSecretFiles(distDir, distDir));

  const assetsIgnore = join(distDir, 'client', '.assetsignore');
  const ignored = existsSync(assetsIgnore)
    ? readFileSync(assetsIgnore, 'utf8')
        .split(/\r?\n/)
        .map((line) => line.trim())
    : [];
  if (!ignored.includes('.dev.vars')) {
    problems.push('client/.assetsignore phải có dòng ".dev.vars"');
  }

  return problems;
}

module.exports = { checkBuildSecurity };

if (require.main === module) {
  const distDir = process.argv[2] ?? join(__dirname, '..', 'apps', 'app', 'dist');
  const problems = checkBuildSecurity(distDir);
  if (problems.length > 0) {
    console.error('Bản build không an toàn:\n- ' + problems.join('\n- '));
    process.exit(1);
  }
  console.log(
    'OK: bản build dùng ENV=production, ASSETS qua Worker, đủ binding rate limit, không có file biến môi trường local.',
  );
}
