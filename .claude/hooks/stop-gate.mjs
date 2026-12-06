// Stop: không cho Claude kết thúc lượt khi code đã đổi mà typecheck/lint/unit test còn đỏ.
import { existsSync, readFileSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { readInput, block, projectDir } from './_lib.mjs';

const input = readInput();
if (input?.stop_hook_active) process.exit(0); // tránh vòng lặp vô hạn

const pkgPath = join(projectDir, 'package.json');
if (!existsSync(pkgPath)) process.exit(0); // chưa có repo (trước T01)
const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
if (!pkg.scripts?.['check:quick']) process.exit(0);

let changed = '';
try {
  changed = execFileSync('git', ['status', '--porcelain'], { cwd: projectDir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
} catch {
  process.exit(0);
}
if (!/\.(ts|tsx|mjs|cjs|js|json|css)\b/m.test(changed)) process.exit(0);

const r = spawnSync('pnpm', ['-s', 'check:quick'], { cwd: projectDir, encoding: 'utf8', shell: process.platform === 'win32' });
if (r.status !== 0) {
  const out = `${r.stdout ?? ''}\n${r.stderr ?? ''}`.trim().split('\n').slice(-40).join('\n');
  block(`\`pnpm check:quick\` đang đỏ. Sửa cho xanh trước khi báo xong (không tắt test):\n${out}`);
}
process.exit(0);
