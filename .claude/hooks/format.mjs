// PostToolUse (Claude: Edit|Write|MultiEdit; Codex: apply_patch): format và sửa lint cho file vừa sửa.
// Không bao giờ chặn.
import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { projectDir, readInput } from './_lib.mjs';
import { isOutside, repoRelative, targetFiles } from './payload.mjs';

const input = readInput();
const bin = (n) => join(projectDir, 'node_modules', '.bin', process.platform === 'win32' ? `${n}.cmd` : n);
const notes = [];

for (const { path, action } of targetFiles(input) ?? []) {
  if (action === 'read' || action === 'delete') continue;
  // Chỉ format file trong repo (không chạy prettier/eslint với config nằm ngoài repo).
  if (isOutside(repoRelative(projectDir, input, path))) continue;
  const abs = resolve(input?.cwd ?? projectDir, path);
  if (!existsSync(abs)) continue;
  if (/\.(ts|tsx|js|mjs|cjs|json|css|md|yml|yaml|html)$/.test(abs) && existsSync(bin('prettier'))) {
    spawnSync(bin('prettier'), ['--write', '--log-level', 'warn', abs], { cwd: projectDir, stdio: 'ignore' });
  }
  if (/\.(ts|tsx)$/.test(abs) && existsSync(bin('eslint'))) {
    const r = spawnSync(bin('eslint'), ['--fix', '--format', 'compact', abs], { cwd: projectDir, encoding: 'utf8' });
    if (r.status && r.stdout) notes.push(`ESLint còn lỗi trong ${path}:\n${r.stdout.slice(0, 2000)}`);
  }
}
// Báo lỗi lint còn lại cho agent biết (không chặn).
if (notes.length) {
  console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext: notes.join('\n\n') } }));
}
process.exit(0);
