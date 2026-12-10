// T36, T37: kiểm dung lượng file nhị phân mới so với origin/main, chạy trên repo git tạm.
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { checkBinarySize, safePath } from './check-binary-size.mjs';

const script = join(dirname(fileURLToPath(import.meta.url)), 'check-binary-size.mjs');
const dirs = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function repo({ withOrigin = true } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'bin-'));
  dirs.push(root);
  const git = (...a) => execFileSync('git', a, { cwd: root, stdio: 'ignore' });
  git('init', '-q', '--initial-branch=work');
  writeFileSync(join(root, 'README.md'), 'x\n');
  writeFileSync(join(root, 'old.png'), bin(800 * 1024)); // có sẵn trên main: không tính
  git('add', '.');
  git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--no-gpg-sign', '-m', 'init');
  if (withOrigin) git('update-ref', 'refs/remotes/origin/main', 'HEAD');
  return { root, git };
}
const bin = (n) =>
  Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0]), Buffer.alloc(n - 5, 1)]);
const commit = (git) => {
  git('add', '.');
  git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--no-gpg-sign', '-m', 'x');
};
const runCli = (root, ci) =>
  spawnSync(process.execPath, [script], {
    cwd: root,
    encoding: 'utf8',
    env: { ...process.env, CI: ci },
  });

describe('checkBinarySize', () => {
  it('file nhị phân mới quá 500 KB thì lỗi, kể cả chưa commit', () => {
    const { root } = repo();
    writeFileSync(join(root, 'big.png'), bin(500 * 1024 + 1));
    const r = checkBinarySize(root);
    expect(r.errors).toHaveLength(1);
    expect(r.errors[0]).toContain('big.png');
  });

  it('tổng file nhị phân mới quá 3 MB thì lỗi dù từng file nhỏ', () => {
    const { root, git } = repo();
    for (let i = 0; i < 7; i++) writeFileSync(join(root, `a${i}.png`), bin(384 * 1024));
    writeFileSync(join(root, 'a7.png'), bin(384 * 1024 + 1));
    commit(git);
    const r = checkBinarySize(root);
    expect(r.files).toHaveLength(8);
    expect(r.errors).toEqual([expect.stringContaining('Tổng 8 file')]);
  });

  it('file có sẵn trên main, file văn bản lớn và file nhị phân nhỏ thì không lỗi', () => {
    const { root, git } = repo();
    writeFileSync(join(root, 'big.txt'), 'a'.repeat(900 * 1024));
    writeFileSync(join(root, 'small.png'), bin(100 * 1024));
    commit(git);
    const r = checkBinarySize(root);
    expect(r.files.map((f) => f.path)).toEqual(['small.png']);
    expect(r.errors).toEqual([]);
  });

  it('file có đuôi ảnh nhưng không có byte 0 vẫn được tính; thư mục chưa track thì bỏ qua', () => {
    const { root } = repo();
    writeFileSync(join(root, 'fake.png'), 'a'.repeat(600 * 1024));
    mkdirSync(join(root, 'sub.png'));
    const r = checkBinarySize(root);
    expect(r.files.map((f) => f.path)).toEqual(['fake.png']);
    expect(r.errors).toHaveLength(1);
  });

  it('CLI thoát mã 1 kèm cách xử lý khi vượt ngưỡng', () => {
    const { root } = repo();
    writeFileSync(join(root, 'big.png'), bin(500 * 1024 + 1));
    const r = runCli(root, 'true');
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('Cách xử lý');
    expect(r.stderr).toContain('big.png: 512.001 byte > 512.000 byte (500 KB) mỗi file');
  });

  it('không có origin/main thì hàm trả warning, không có lỗi', () => {
    const { root } = repo({ withOrigin: false });
    writeFileSync(join(root, 'big.png'), bin(600 * 1024));
    const r = checkBinarySize(root);
    expect(r.errors).toEqual([]);
    expect(r.warning).toContain('origin/main');
  });

  it('CI chấp nhận đúng ngưỡng 500 KiB mỗi file và 3 MiB mỗi nhánh', () => {
    const { root, git } = repo();
    for (let i = 0; i < 6; i++) writeFileSync(join(root, `a${i}.png`), bin(500 * 1024));
    writeFileSync(join(root, 'b.png'), bin(72 * 1024));
    commit(git);
    const r = runCli(root, 'true');
    expect(r.status).toBe(0);
    expect(r.stderr).toBe('');
    expect(r.stdout).toContain('OK: 7 file nhị phân mới');
  });

  it('.gitattributes coi file nhị phân là văn bản thì vẫn bị tính (dò byte 0)', () => {
    const { root, git } = repo();
    writeFileSync(join(root, '.gitattributes'), '*.dat diff\n');
    writeFileSync(join(root, 'x.dat'), Buffer.alloc(600 * 1024));
    commit(git);
    const r = checkBinarySize(root);
    expect(r.files.map((f) => f.path)).toEqual(['x.dat']);
    expect(r.errors).toEqual([expect.stringContaining('x.dat')]);
  });

  // Windows không cho tạo tên file có ký tự xuống dòng; CI (Linux) chạy ca này.
  it.skipIf(process.platform === 'win32')(
    'tên file có xuống dòng vẫn được tính và in đã escape',
    () => {
      const { root, git } = repo();
      writeFileSync(join(root, 'a\n::warning::x.png'), bin(600 * 1024));
      commit(git);
      const r = runCli(root, 'true');
      expect(r.status).toBe(1);
      expect(r.stderr).toContain('a\\x0a::warning::x.png');
      expect(r.stderr).not.toContain('\n::warning::');
    },
  );

  it('safePath escape ký tự điều khiển', () => {
    expect(safePath('a\nb\rc\u001b.png')).toBe('a\\x0ab\\x0dc\\x1b.png');
    expect(safePath('ảnh bình thường.png')).toBe('ảnh bình thường.png');
  });

  it.each(['thiếu origin/main', 'origin/main không có tổ tiên chung'])('CLI khi %s', (scenario) => {
    const { root, git } = repo({ withOrigin: false });
    if (scenario === 'origin/main không có tổ tiên chung') {
      git('checkout', '--orphan', 'unrelated');
      commit(git);
      git('update-ref', 'refs/remotes/origin/main', 'HEAD');
      git('checkout', 'work');
    }

    const ci = runCli(root, 'true');
    expect(ci.status).toBe(1);
    expect(ci.stderr).toContain('Không tính được merge-base');
    expect(ci.stderr).toContain('Kiểm tra bước checkout');
    expect(ci.stdout).toBe('');

    const local = runCli(root, 'false');
    expect(local.status).toBe(0);
    expect(local.stderr).toContain('Cảnh báo: Không tính được merge-base');
    expect(local.stdout).toBe('');
  });
});
