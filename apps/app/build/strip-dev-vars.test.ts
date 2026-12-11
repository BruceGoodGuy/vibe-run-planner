import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEV_VARS_FILE, shouldStripDevVars, stripDevVars } from './strip-dev-vars';

describe('shouldStripDevVars', () => {
  it.each([
    [undefined, true],
    ['production', true],
    ['', true],
    ['test', false],
  ])('CLOUDFLARE_ENV=%j thì xoá: %s', (env, expected) => {
    expect(shouldStripDevVars(env)).toBe(expected);
  });
});

describe('stripDevVars', () => {
  const dirs: string[] = [];
  afterEach(() => {
    vi.unstubAllEnvs();
    for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
  });

  /** Thư mục bundle Worker giả có bản chép chứa FAKE=1, rồi chạy hook writeBundle. */
  function build(cloudflareEnv: string | undefined): string {
    const dir = mkdtempSync(join(tmpdir(), 'worker-'));
    dirs.push(dir);
    writeFileSync(join(dir, DEV_VARS_FILE), 'FAKE=1\n');
    writeFileSync(join(dir, 'index.js'), '');
    vi.stubEnv('CLOUDFLARE_ENV', cloudflareEnv);
    const hook = stripDevVars().writeBundle as (options: { dir?: string }) => void;
    hook({ dir });
    return dir;
  }

  it('build production thì xoá bản chép, giữ file khác', () => {
    const dir = build(undefined);
    expect(existsSync(join(dir, DEV_VARS_FILE))).toBe(false);
    expect(existsSync(join(dir, 'index.js'))).toBe(true);
  });

  it('build cho e2e (CLOUDFLARE_ENV=test) thì giữ bản chép cho vite preview', () => {
    expect(existsSync(join(build('test'), DEV_VARS_FILE))).toBe(true);
  });

  it('chỉ chạy khi build, không chạy cho môi trường client', () => {
    const plugin = stripDevVars();
    expect(plugin.apply).toBe('build');
    const applies = plugin.applyToEnvironment as (env: { name: string }) => boolean;
    expect(applies({ name: 'client' })).toBe(false);
    expect(applies({ name: 'vibe_run_planner' })).toBe(true);
  });
});
