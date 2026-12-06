// SessionStart: nạp nhanh trạng thái task và nhánh hiện tại vào ngữ cảnh.
import { existsSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { projectDir } from './_lib.mjs';

const lines = ['## Trạng thái dự án (tự động)'];
try {
  const branch = execFileSync('git', ['branch', '--show-current'], { cwd: projectDir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  lines.push(`- Nhánh: \`${branch || '(detached)'}\``);
} catch { /* không phải repo git */ }

const idx = join(projectDir, 'docs/tasks/TASKS.md');
if (existsSync(idx)) {
  const rows = readFileSync(idx, 'utf8').split('\n').filter((l) => /^\| T\d+/.test(l));
  const by = (s) => rows.filter((r) => r.trim().endsWith(`| ${s} |`));
  const id = (r) => r.split('|')[1].trim();
  lines.push(`- Task: ${by('done').length} done · ${by('review').length} review · ${by('doing').length} doing · ${by('todo').length} todo`);
  const doing = by('doing').map(id);
  if (doing.length) lines.push(`- Đang làm: ${doing.join(', ')}. Đọc file task và mục "Ghi chú" trước khi tiếp tục.`);
}
if (!existsSync(join(projectDir, 'package.json'))) lines.push('- Repo chưa được dựng. Task đầu tiên là T01.');
lines.push('- Luật: làm theo `docs/WORKFLOW.md`; luôn dừng chờ Penn duyệt plan trước khi code.');
console.log(lines.join('\n'));
