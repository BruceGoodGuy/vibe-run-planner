// Kiểm cấu hình Worker trong bản build trước khi đưa lên production (T05). Chạy sau `pnpm build`.
// Bản build bằng CLOUDFLARE_ENV=test (e2e) bật /api/__test__/* và nới rate limit: không được lên.
const { readFileSync } = require('node:fs');
const { join } = require('node:path');

const file = join(__dirname, '..', 'apps', 'app', 'dist', 'vibe_run_planner', 'wrangler.json');

let config;
try {
  config = JSON.parse(readFileSync(file, 'utf8'));
} catch {
  console.error(`Không đọc được ${file}. Chạy "pnpm build" trước.`);
  process.exit(1);
}

const problems = [];
if (config.vars?.ENV !== 'production') {
  problems.push(`vars.ENV là ${JSON.stringify(config.vars?.ENV)}, phải là "production"`);
}
if (config.assets?.binding !== 'ASSETS' || config.assets?.run_worker_first !== true) {
  problems.push('assets phải có binding ASSETS và run_worker_first: true (header cho mọi file)');
}
const limiters = (config.ratelimits ?? []).map((r) => r.name).sort();
if (limiters.join(',') !== 'RATE_LIMIT_API,RATE_LIMIT_AUTH') {
  problems.push(`ratelimits phải có RATE_LIMIT_API và RATE_LIMIT_AUTH, đang có: ${limiters}`);
}

if (problems.length > 0) {
  console.error('Cấu hình Worker trong bản build không an toàn:\n- ' + problems.join('\n- '));
  process.exit(1);
}
console.log('OK: bản build dùng ENV=production, ASSETS qua Worker, đủ binding rate limit.');
