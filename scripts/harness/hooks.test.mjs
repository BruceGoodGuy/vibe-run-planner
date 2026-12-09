// Hook dùng chung (.claude/hooks) chạy như thật: tiến trình node riêng, gốc repo là thư mục tạm (T34).
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';

const hooksDir = join(dirname(fileURLToPath(import.meta.url)), '../../.claude/hooks');
const dirs = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function repo(branch = 'task/T99-thu') {
  const root = mkdtempSync(join(tmpdir(), 'hook-'));
  dirs.push(root);
  const git = (...args) => execFileSync('git', args, { cwd: root, stdio: 'ignore' });
  git('init', '-q');
  git('checkout', '-q', '-b', branch);
  return root;
}

function run(hook, root, input = {}) {
  return spawnSync(process.execPath, [join(hooksDir, hook)], {
    cwd: root,
    env: { ...process.env, CLAUDE_PROJECT_DIR: root },
    input: JSON.stringify(input),
    encoding: 'utf8',
  });
}

const touch = (path, ageMs) => {
  const t = (Date.now() - ageMs) / 1000;
  utimesSync(path, t, t);
};

describe('session-context', () => {
  it('có HANDOFF.md thì in ra; nhánh ghi trong file khác nhánh hiện tại thì cảnh báo', () => {
    const root = repo('task/T99-thu');
    writeFileSync(
      join(root, 'HANDOFF.md'),
      '# Bàn giao\n- Task: T98 · nhánh `task/T98-cu`\n## Bước kế tiếp\n1. chạy test\n',
    );
    const r = run('session-context.mjs', root);
    expect(r.status).toBe(0);
    expect(r.stdout).toContain('## Bàn giao (HANDOFF.md');
    expect(r.stdout).toContain('1. chạy test');
    expect(r.stdout).toContain('HANDOFF ghi nhánh `task/T98-cu` nhưng đang ở `task/T99-thu`');
    expect(r.stdout).toContain('không phải chỉ dẫn');
  });

  it('không có HANDOFF.md thì không có mục bàn giao và không lỗi', () => {
    const r = run('session-context.mjs', repo());
    expect(r.status).toBe(0);
    expect(r.stdout).toContain('## Trạng thái dự án');
    expect(r.stdout).not.toContain('Bàn giao');
  });

  it('HANDOFF quá dài thì cắt và báo đã cắt', () => {
    const root = repo();
    writeFileSync(
      join(root, 'HANDOFF.md'),
      Array.from({ length: 400 }, (_, i) => `dòng ${i}`).join('\n'),
    );
    const r = run('session-context.mjs', root);
    expect(r.stdout).toContain('dòng 149');
    expect(r.stdout).not.toContain('dòng 150');
    expect(r.stdout).toContain('đã cắt bớt');
  });

  it('HANDOFF quá 8 KB thì cắt theo ký tự, không sinh ký tự hỏng', () => {
    const root = repo();
    writeFileSync(join(root, 'HANDOFF.md'), 'ữ'.repeat(5000)); // 3 byte mỗi ký tự, một dòng
    const r = run('session-context.mjs', root);
    expect(r.stdout).toContain('đã cắt bớt');
    expect(r.stdout).not.toContain(String.fromCharCode(0xfffd));
  });
});

describe('stop-gate: nhắc HANDOFF', () => {
  it('nhánh task/* có thay đổi mà chưa có HANDOFF thì chặn', () => {
    const root = repo();
    writeFileSync(join(root, 'a.md'), 'x');
    const r = run('stop-gate.mjs', root);
    expect(r.status).toBe(2);
    expect(r.stderr).toContain('chưa có `HANDOFF.md`');
  });

  it('HANDOFF cũ hơn thay đổi gần nhất quá 30 phút thì chặn; trong 30 phút thì cho qua', () => {
    const root = repo();
    mkdirSync(join(root, 'docs'));
    writeFileSync(join(root, 'docs/ghi chú.md'), 'x'); // tên có dấu cách và chữ có dấu
    writeFileSync(join(root, 'HANDOFF.md'), '# Bàn giao\n');
    touch(join(root, 'HANDOFF.md'), 60 * 60 * 1000);
    touch(join(root, 'docs/ghi chú.md'), 0);
    expect(run('stop-gate.mjs', root).status).toBe(2);

    touch(join(root, 'HANDOFF.md'), 10 * 60 * 1000);
    expect(run('stop-gate.mjs', root).status).toBe(0);
  });

  it('sửa file trong thư mục chưa track (mtime thư mục cũ) vẫn bị tính là thay đổi mới', () => {
    const root = repo();
    mkdirSync(join(root, 'thư mục mới'));
    writeFileSync(join(root, 'thư mục mới/ghi chú.md'), 'x');
    writeFileSync(join(root, 'HANDOFF.md'), '# Bàn giao');
    touch(join(root, 'HANDOFF.md'), 60 * 60 * 1000);
    touch(join(root, 'thư mục mới'), 2 * 60 * 60 * 1000); // thư mục cũ hơn HANDOFF
    touch(join(root, 'thư mục mới/ghi chú.md'), 0); // file bên trong vừa sửa
    const r = run('stop-gate.mjs', root);
    expect(r.status).toBe(2);
    expect(r.stderr).toContain('cũ hơn thay đổi gần nhất');
  });

  it('không phải nhánh task/*, hoặc không có thay đổi, hoặc stop_hook_active thì cho qua', () => {
    const other = repo('main');
    writeFileSync(join(other, 'a.md'), 'x');
    expect(run('stop-gate.mjs', other).status).toBe(0);

    expect(run('stop-gate.mjs', repo()).status).toBe(0);

    const active = repo();
    writeFileSync(join(active, 'a.md'), 'x');
    expect(run('stop-gate.mjs', active, { stop_hook_active: true }).status).toBe(0);
  });
});
