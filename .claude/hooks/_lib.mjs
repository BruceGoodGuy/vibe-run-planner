// Tiện ích chung cho các hook, dùng cho cả Claude Code và Codex. Chỉ dùng thư viện có sẵn của Node.
import { existsSync, readFileSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

export function readInput() {
  try {
    const raw = readFileSync(0, 'utf8');
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

// exit 2 + stderr: chặn hành động và gửi lý do cho agent.
export function block(reason) {
  process.stderr.write(`[harness] ${reason}\n`);
  process.exit(2);
}

// Claude Code đặt CLAUDE_PROJECT_DIR; Codex thì không, nên lấy gốc repo git từ cwd (T34).
function resolveProjectDir() {
  if (process.env.CLAUDE_PROJECT_DIR) return process.env.CLAUDE_PROJECT_DIR;
  // Loader của Codex tự tìm gốc repo (không qua git, xem codex-hooks.mjs).
  if (process.env.RUN_PLANNER_ROOT) return process.env.RUN_PLANNER_ROOT;
  try {
    return execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return process.cwd();
  }
}

export const projectDir = resolveProjectDir();

export const HANDOFF_FILE = 'HANDOFF.md';
const HANDOFF_MAX_LINES = 150;
const HANDOFF_MAX_BYTES = 8 * 1024;

/** Nội dung HANDOFF.md (đã cắt cho vừa context) cùng thời điểm sửa; không có thì null. */
export function readHandoff(dir = projectDir) {
  const path = join(dir, HANDOFF_FILE);
  if (!existsSync(path)) return null;
  let text = readFileSync(path, 'utf8').replace(/\r\n?/g, '\n');
  let truncated = false;
  const lines = text.split('\n');
  if (lines.length > HANDOFF_MAX_LINES) {
    text = lines.slice(0, HANDOFF_MAX_LINES).join('\n');
    truncated = true;
  }
  if (Buffer.byteLength(text) > HANDOFF_MAX_BYTES) {
    // Cắt theo ký tự (không cắt đôi một ký tự UTF-8 nhiều byte).
    const chars = [...text];
    while (Buffer.byteLength(chars.join('')) > HANDOFF_MAX_BYTES) chars.length -= Math.max(1, Math.ceil(chars.length / 50));
    text = chars.join('');
    truncated = true;
  }
  return { text: text.trimEnd(), truncated, mtimeMs: statSync(path).mtimeMs };
}

export function currentBranch(dir = projectDir) {
  try {
    return execFileSync('git', ['branch', '--show-current'], { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return null;
  }
}
