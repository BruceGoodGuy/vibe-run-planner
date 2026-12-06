// Tiện ích chung cho các hook. Chỉ dùng thư viện có sẵn của Node.
import { readFileSync } from 'node:fs';

export function readInput() {
  try {
    const raw = readFileSync(0, 'utf8');
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

// exit 2 + stderr: Claude Code chặn hành động và gửi lý do cho Claude.
export function block(reason) {
  process.stderr.write(`[harness] ${reason}\n`);
  process.exit(2);
}

export const projectDir = process.env.CLAUDE_PROJECT_DIR || process.cwd();
