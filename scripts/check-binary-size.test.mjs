// T36: kiểm dung lượng file nhị phân mới so với origin/main, chạy trên repo git tạm.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { checkBinarySize } from './check-binary-size.mjs';

const dirs = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function repo({ withOrigin = true } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'bin-'));
  dirs.push(root);
  const git = (...a) => execFileSync('git', a, { cwd: root, stdio: 'ignore' });
  git('init', '-q');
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

describe('checkBinarySize', () => {
  it('file nhị phân mới quá 500 KB thì lỗi, kể cả chưa commit', () => {
    const { root } = repo();
    writeFileSync(join(root, 'big.png'), bin(600 * 1024));
    const r = checkBinarySize(root);
    expect(r.errors).toHaveLength(1);
    expect(r.errors[0]).toContain('big.png');
  });

  it('tổng file nhị phân mới quá 3 MB thì lỗi dù từng file nhỏ', () => {
    const { root, git } = repo();
    for (let i = 0; i < 8; i++) writeFileSync(join(root, `a${i}.png`), bin(450 * 1024));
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

  it('không có origin/main thì cảnh báo và cho qua', () => {
    const { root } = repo({ withOrigin: false });
    writeFileSync(join(root, 'big.png'), bin(600 * 1024));
    const r = checkBinarySize(root);
    expect(r.errors).toEqual([]);
    expect(r.warning).toContain('origin/main');
  });
});
