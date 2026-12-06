// PostToolUse (Edit|Write): format và sửa lint cho file vừa sửa. Không bao giờ chặn.
import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { readInput, projectDir } from './_lib.mjs';

const input = readInput();
const file = input?.tool_input?.file_path;
if (!file) process.exit(0);
const abs = resolve(projectDir, file);
const bin = (n) => join(projectDir, 'node_modules', '.bin', process.platform === 'win32' ? `${n}.cmd` : n);

if (/\.(ts|tsx|js|mjs|cjs|json|css|md|yml|yaml|html)$/.test(abs) && existsSync(bin('prettier'))) {
  spawnSync(bin('prettier'), ['--write', '--log-level', 'warn', abs], { cwd: projectDir, stdio: 'ignore' });
}
if (/\.(ts|tsx)$/.test(abs) && existsSync(bin('eslint'))) {
  const r = spawnSync(bin('eslint'), ['--fix', '--format', 'compact', abs], { cwd: projectDir, encoding: 'utf8' });
  if (r.status && r.stdout) {
    // Báo lỗi lint còn lại cho Claude biết (không chặn).
    console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext: `ESLint còn lỗi trong ${file}:\n${r.stdout.slice(0, 2000)}` } }));
  }
}
process.exit(0);
