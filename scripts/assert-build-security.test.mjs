// T49: kiểm bản build với thư mục dist giả trong thư mục tạm. File "secret" chỉ chứa FAKE=1.
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { spawnClean } from './harness/git-env.mjs';

const script = join(dirname(fileURLToPath(import.meta.url)), 'assert-build-security.cjs');
const { checkBuildSecurity } = createRequire(import.meta.url)(script);

const validConfig = {
  vars: { ENV: 'production' },
  assets: { binding: 'ASSETS', run_worker_first: true },
  ratelimits: [{ name: 'RATE_LIMIT_AUTH' }, { name: 'RATE_LIMIT_API' }],
};

const dirs = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function dist({ config = validConfig, assetsIgnore = 'wrangler.json\n.dev.vars\n' } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'dist-'));
  dirs.push(root);
  mkdirSync(join(root, 'vibe_run_planner'));
  mkdirSync(join(root, 'client', 'assets'), { recursive: true });
  writeFileSync(join(root, 'vibe_run_planner', 'wrangler.json'), JSON.stringify(config));
  writeFileSync(join(root, 'vibe_run_planner', 'index.js'), 'export default {};\n');
  writeFileSync(join(root, 'client', 'index.html'), '<!doctype html>\n');
  if (assetsIgnore !== null) writeFileSync(join(root, 'client', '.assetsignore'), assetsIgnore);
  return root;
}
const fake = (root, ...path) => writeFileSync(join(root, ...path), 'FAKE=1\n');

describe('checkBuildSecurity', () => {
  it('bản build hợp lệ thì không có vấn đề', () => {
    expect(checkBuildSecurity(dist())).toEqual([]);
  });

  it.each([
    [['client', '.dev.vars'], 'client/.dev.vars'],
    [['client', '.dev.vars.test'], 'client/.dev.vars.test'],
    [['client', 'assets', '.env.local'], 'client/assets/.env.local'],
    [['client', '.env'], 'client/.env'],
    [['vibe_run_planner', '.dev.vars'], 'vibe_run_planner/.dev.vars'],
    [['vibe_run_planner', '.env.production'], 'vibe_run_planner/.env.production'],
    [['client', '.ENV'], 'client/.ENV'],
    [['client', '.Dev.Vars'], 'client/.Dev.Vars'],
  ])('có file %j thì báo lỗi', (path, shown) => {
    const root = dist();
    fake(root, ...path);
    expect(checkBuildSecurity(root)).toEqual([expect.stringContaining(shown)]);
  });

  it('file mẫu hay tên chỉ chứa chữ env ở giữa thì không tính', () => {
    const root = dist();
    writeFileSync(join(root, 'client', 'assets', 'dev.vars-guide.js'), '');
    writeFileSync(join(root, 'client', 'assets', 'my.env.js'), '');
    expect(checkBuildSecurity(root)).toEqual([]);
  });

  it('symlink tới thư mục ngoài dist thì báo lỗi, không đi theo', () => {
    const root = dist();
    const outside = mkdtempSync(join(tmpdir(), 'outside-'));
    dirs.push(outside);
    fake(outside, '.dev.vars');
    // `junction`: Windows tạo được không cần quyền admin; các hệ khác bỏ qua tham số này.
    symlinkSync(outside, join(root, 'client', 'linked'), 'junction');
    expect(checkBuildSecurity(root)).toEqual([expect.stringContaining('client/linked: symlink')]);
  });

  it('thiếu .assetsignore thì báo lỗi', () => {
    expect(checkBuildSecurity(dist({ assetsIgnore: null }))).toEqual([
      expect.stringContaining('.assetsignore'),
    ]);
  });

  it.each([
    ['không có dòng .dev.vars', 'wrangler.json\n'],
    ['chỉ có biến thể khác tên', 'wrangler.json\n.dev.vars.example\n# .dev.vars\n'],
  ])('.assetsignore %s thì báo lỗi', (_name, content) => {
    expect(checkBuildSecurity(dist({ assetsIgnore: content }))).toEqual([
      expect.stringContaining('.assetsignore'),
    ]);
  });

  it('.assetsignore xuống dòng kiểu Windows vẫn nhận dòng .dev.vars', () => {
    expect(checkBuildSecurity(dist({ assetsIgnore: 'wrangler.json\r\n.dev.vars\r\n' }))).toEqual(
      [],
    );
  });

  it.each([
    ['ENV=test', { ...validConfig, vars: { ENV: 'test' } }, 'vars.ENV'],
    [
      'thiếu rate limit',
      { ...validConfig, ratelimits: [{ name: 'RATE_LIMIT_API' }] },
      'ratelimits',
    ],
    ['assets không qua Worker', { ...validConfig, assets: { binding: 'ASSETS' } }, 'assets'],
  ])('giữ kiểm cũ: %s thì báo lỗi', (_name, config, shown) => {
    expect(checkBuildSecurity(dist({ config }))).toEqual([expect.stringContaining(shown)]);
  });

  it('không có wrangler.json thì báo lỗi, không ném', () => {
    const root = dist();
    rmSync(join(root, 'vibe_run_planner', 'wrangler.json'));
    expect(checkBuildSecurity(root)).toEqual([expect.stringContaining('pnpm build')]);
  });
});

describe('CLI', () => {
  const run = (root) => spawnClean(process.execPath, [script, root], { encoding: 'utf8' });

  it('bản build hợp lệ thì thoát 0', () => {
    expect(run(dist()).status).toBe(0);
  });

  it('có .dev.vars trong client thì thoát 1 và nêu tên file', () => {
    const root = dist();
    fake(root, 'client', '.dev.vars');
    const r = run(root);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('client/.dev.vars');
  });
});
