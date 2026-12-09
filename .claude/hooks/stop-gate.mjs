// Stop: không cho agent kết thúc lượt khi
//  - code đã đổi mà typecheck/lint/unit test còn đỏ;
//  - đang làm task (nhánh task/*) mà HANDOFF.md chưa có hoặc cũ hơn thay đổi gần nhất quá 30 phút (T34).
import { existsSync, readFileSync, statSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { block, currentBranch, HANDOFF_FILE, projectDir, readHandoff, readInput } from './_lib.mjs';

const HANDOFF_STALE_MS = 30 * 60 * 1000;

const input = readInput();
if (input?.stop_hook_active) process.exit(0); // tránh vòng lặp vô hạn

let porcelain;
try {
  porcelain = execFileSync('git', ['status', '--porcelain', '-z', '--untracked-files=all'], { cwd: projectDir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
} catch {
  process.exit(0); // không phải repo git
}

// `--untracked-files=all`: liệt kê từng file trong thư mục chưa track (mtime thư mục không đổi khi sửa file bên trong).
// `-z`: mỗi mục là "XY path", ngăn bằng NUL; đổi tên/sao chép có thêm một mục là đường dẫn cũ.
const changed = [];
const entries = porcelain.split('\0');
for (let i = 0; i < entries.length; i++) {
  const e = entries[i];
  if (e.length < 4) continue;
  changed.push({ status: e.slice(0, 2), path: e.slice(3) });
  if (/[RC]/.test(e[0])) i++;
}

const reasons = [];

const pkgPath = join(projectDir, 'package.json');
const pkg = existsSync(pkgPath) ? JSON.parse(readFileSync(pkgPath, 'utf8')) : null;
if (pkg?.scripts?.['check:quick'] && changed.some((c) => /\.(ts|tsx|mjs|cjs|js|json|css)$/.test(c.path))) {
  const r = spawnSync('pnpm', ['-s', 'check:quick'], { cwd: projectDir, encoding: 'utf8', shell: process.platform === 'win32' });
  if (r.status !== 0) {
    const out = `${r.stdout ?? ''}\n${r.stderr ?? ''}`.trim().split('\n').slice(-40).join('\n');
    reasons.push(`\`pnpm check:quick\` đang đỏ. Sửa cho xanh trước khi báo xong (không tắt test):\n${out}`);
  }
}

const branch = currentBranch();
if (branch?.startsWith('task/') && changed.length) {
  let newest = 0;
  for (const c of changed) {
    if (c.path === HANDOFF_FILE) continue;
    try {
      newest = Math.max(newest, statSync(join(projectDir, c.path)).mtimeMs);
    } catch {
      /* file đã xoá */
    }
  }
  const handoff = readHandoff();
  const template = 'theo mẫu `docs/HANDOFF.template.md` (task, bước WORKFLOW, đã xong, đang dở, bước kế tiếp, bẫy)';
  if (!handoff) reasons.push(`Đang làm \`${branch}\` mà chưa có \`HANDOFF.md\`. Tạo file ở gốc repo ${template} để agent khác làm tiếp được.`);
  else if (newest - handoff.mtimeMs > HANDOFF_STALE_MS) reasons.push(`\`HANDOFF.md\` cũ hơn thay đổi gần nhất quá 30 phút. Cập nhật ${template}.`);
}

if (reasons.length) block(reasons.join('\n\n'));
process.exit(0);
