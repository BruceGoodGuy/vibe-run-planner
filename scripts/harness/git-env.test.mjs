// T48: test harness chạy trong hook git (GIT_DIR đã đặt) không được ghi vào repo thật.
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanGitEnv, git, gitOut, spawnClean, spawnUnfiltered, stripGitEnv } from './git-env.mjs';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '../..');
const dirs = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

describe('cleanGitEnv', () => {
  it('bỏ mọi biến GIT_*, giữ biến khác', () => {
    const base = {
      PATH: '/bin',
      HOME: '/h',
      GIT_DIR: '/real/.git',
      GIT_WORK_TREE: '/real',
      GIT_INDEX_FILE: '/real/.git/index',
      GIT_COMMON_DIR: '/real/.git',
      GIT_OBJECT_DIRECTORY: '/real/.git/objects',
      GIT_PREFIX: 'sub/',
      git_dir: '/real/.git', // tên biến trên Windows không phân biệt hoa thường
      MY_GIT_THING: 'giữ', // chỉ lọc tiền tố
    };
    expect(cleanGitEnv(base)).toEqual({ PATH: '/bin', HOME: '/h', MY_GIT_THING: 'giữ' });
  });

  it('không sửa object gốc', () => {
    const base = { GIT_DIR: '/real/.git', A: '1' };
    cleanGitEnv(base, { B: '2' });
    expect(base).toEqual({ GIT_DIR: '/real/.git', A: '1' });
  });

  it('gộp extra, nhưng GIT_* trong extra cũng bị bỏ', () => {
    expect(cleanGitEnv({ A: '1' }, { B: '2', GIT_DIR: '/x', A: '3' })).toEqual({ A: '3', B: '2' });
  });

  it('bỏ giá trị undefined (khoá đã delete bằng cách gán undefined)', () => {
    expect(cleanGitEnv({ A: '1', B: undefined })).toEqual({ A: '1' });
  });

  it('stripGitEnv xoá GIT_* tại chỗ', () => {
    const env = { GIT_DIR: '/x', Git_Index_File: '/y', A: '1' };
    stripGitEnv(env);
    expect(env).toEqual({ A: '1' });
  });

  it('tiến trình con qua spawnClean không thấy GIT_* dù env truyền vào có', () => {
    const r = spawnClean(
      process.execPath,
      [
        '-e',
        'process.stdout.write(Object.keys(process.env).filter(k=>/^git_/i.test(k)).join(","))',
      ],
      { env: { ...process.env, GIT_DIR: '/real/.git' }, encoding: 'utf8' },
    );
    expect(r.status).toBe(0);
    expect(r.stdout).toBe('');
  });
});

// Repo "thật" giả: có commit, nhánh main, origin/main và origin/HEAD, như repo chính.
function fakeRealRepo() {
  const root = mkdtempSync(join(tmpdir(), 'real-'));
  dirs.push(root);
  git(root, 'init', '-q', '--initial-branch=main');
  writeFileSync(join(root, 'README.md'), 'x\n');
  git(root, 'add', '.');
  git(
    root,
    '-c',
    'user.name=t',
    '-c',
    'user.email=t@t',
    'commit',
    '-q',
    '--no-gpg-sign',
    '-m',
    'a',
  );
  git(root, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
  git(root, 'symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/main');
  return root;
}
const snapshot = (root) => ({
  config: readFileSync(join(root, '.git/config'), 'utf8'),
  head: readFileSync(join(root, '.git/HEAD'), 'utf8'),
  refs: gitOut(root, 'for-each-ref', '--format=%(refname) %(objectname) %(symref)'),
});

// Các ca có init/checkout/commit/update-ref/config trên repo tạm (sự cố 2026-12-10).
const GIT_WRITING_CASES = [
  'có HANDOFF.md thì in ra',
  'file hook bị sửa thì chặn',
  'đặt core.worktree',
  'CLI khi',
  'file nhị phân mới quá 500 KB',
];
const GIT_WRITING_FILES = [
  'scripts/harness/hooks.test.mjs',
  'scripts/harness/guards.test.mjs',
  'scripts/check-binary-size.test.mjs',
];

describe('hồi quy GIT_DIR (hook pre-push trong worktree phụ)', () => {
  it('chạy test harness với GIT_DIR trỏ tới repo khác thì repo đó không đổi config, nhánh, ref', () => {
    const real = fakeRealRepo();
    const out = join(real, 'vitest-report.json'); // ngoài .git, không vào snapshot
    const before = snapshot(real);
    const require = createRequire(import.meta.url);
    const pkg = require.resolve('vitest/package.json');
    const bin = join(dirname(pkg), require(pkg).bin.vitest);
    // Mô phỏng hook: git đặt GIT_DIR cho tiến trình vitest. Không đi qua spawnClean vì
    // chính GIT_DIR là điều cần dựng lại; lệnh này không gọi git trực tiếp.
    const env = { ...cleanGitEnv(), GIT_DIR: join(real, '.git') };
    for (const k of Object.keys(env)) if (/^VITEST/i.test(k)) delete env[k];
    const r = spawnUnfiltered(
      process.execPath,
      [
        bin,
        'run',
        '--project',
        'scripts',
        '--reporter=json',
        `--outputFile=${out}`,
        '-t',
        GIT_WRITING_CASES.join('|'),
        ...GIT_WRITING_FILES,
      ],
      { cwd: repoRoot, env, encoding: 'utf8' },
    );
    expect(snapshot(real)).toEqual(before);
    expect(r.status, r.stdout + r.stderr).toBe(0);
    // Đổi tên ca thì `-t` không khớp gì mà vitest vẫn thoát 0: kiểm đúng số ca đã chạy.
    // 1 ca hooks, 2 ca guards, 3 ca check-binary-size (CLI khi … có 2 biến thể).
    const report = JSON.parse(readFileSync(out, 'utf8'));
    expect(report.numPassedTests).toBe(6);
    expect(report.numFailedTests).toBe(0);
  }, 180_000);
});

describe('chỉ git-env.mjs gọi tiến trình con', () => {
  const scriptsDir = join(repoRoot, 'scripts');
  const testFiles = () =>
    readdirSync(scriptsDir, { recursive: true })
      .map((f) => String(f))
      .filter((f) => f.endsWith('.test.mjs'))
      .map((f) => ({
        name: relative(repoRoot, join(scriptsDir, f)).split(sep).join('/'),
        src: readFileSync(join(scriptsDir, f), 'utf8'),
      }));

  it('không file test nào trong scripts/ tự import child_process', () => {
    const offenders = testFiles()
      .filter(({ src }) => /(['"`])(node:)?child_process\1/.test(src))
      .map(({ name }) => name);
    expect(offenders).toEqual([]);
  });

  it('chỉ test hồi quy được dùng spawnUnfiltered', () => {
    const offenders = testFiles()
      .filter(({ src }) => src.includes('spawnUnfiltered'))
      .map(({ name }) => name);
    expect(offenders).toEqual(['scripts/harness/git-env.test.mjs']);
  });
});
