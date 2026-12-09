// Guard dùng chung cho Claude Code và Codex (T35): payload thật của hai công cụ, chạy như tiến trình riêng.
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '../..');
const hooksDir = join(repoRoot, '.claude/hooks');
const dirs = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function repo() {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'guard-')));
  dirs.push(root);
  execFileSync('git', ['init', '-q'], { cwd: root, stdio: 'ignore' });
  return root;
}

const SECRET = '.dev' + '.vars';
const FORCE = 'push --' + 'force';

function run(hook, input, { root = repo(), env = {} } = {}) {
  const e = { ...process.env, CLAUDE_PROJECT_DIR: root, ...env };
  delete e.RUN_PLANNER_ALLOW_PROTECTED;
  Object.assign(e, env);
  return spawnSync(process.execPath, [join(hooksDir, hook)], {
    cwd: root,
    env: e,
    input: JSON.stringify(input),
    encoding: 'utf8',
  });
}

const patch = (...lines) => ({
  tool_name: 'apply_patch',
  tool_input: { command: ['*** Begin Patch', ...lines, '*** End Patch'].join('\n') },
});
const add = (path) => patch(`*** Add File: ${path}`, '+x');

describe('guard-files với apply_patch của Codex', () => {
  it.each([
    ['Add', add('.github/workflows/ci.yml')],
    ['Update', patch('*** Update File: .claude/settings.json', '@@', '-a', '+b')],
    ['Delete', patch('*** Delete File: docs/plan-engine-spec.md')],
    ['Move', patch('*** Update File: notes.md', '*** Move to: AGENTS.md', '@@', '-a', '+b')],
    ['harness script', add('scripts/harness/lib.mjs')],
    ['wrangler', add('apps/app/wrangler.jsonc')],
  ])('%s vào file cần hỏi Penn thì chặn', (_, input) => {
    const r = run('guard-files.mjs', input);
    expect(r.status).toBe(2);
    expect(r.stderr).toContain('RUN_PLANNER_ALLOW_PROTECTED=1');
  });

  it('chặn cả khi file nằm sau một file thường trong cùng patch', () => {
    const r = run(
      'guard-files.mjs',
      patch('*** Add File: src/a.ts', '+x', '*** Add File: .codex/config.toml', '+y'),
    );
    expect(r.status).toBe(2);
    expect(r.stderr).toContain('.codex/config.toml');
  });

  it('đường dẫn tương đối theo cwd của phiên Codex', () => {
    const root = repo();
    const input = { ...patch('*** Update File: plan-engine-spec.md'), cwd: join(root, 'docs') };
    expect(run('guard-files.mjs', input, { root }).status).toBe(2);
  });

  it('file thường thì cho qua', () => {
    expect(run('guard-files.mjs', add('packages/domain/src/x.ts')).status).toBe(0);
  });

  it('RUN_PLANNER_ALLOW_PROTECTED=1 mở khoá file harness nhưng không mở khoá secret', () => {
    const env = { RUN_PLANNER_ALLOW_PROTECTED: '1' };
    expect(run('guard-files.mjs', add('.claude/hooks/x.mjs'), { env }).status).toBe(0);
    const r = run('guard-files.mjs', add(`apps/app/${SECRET}`), { env });
    expect(r.status).toBe(2);
    expect(r.stderr).toContain('secret');
  });

  it('patch vào file secret thì chặn', () => {
    expect(run('guard-files.mjs', patch(`*** Update File: apps/app/${SECRET}`)).status).toBe(2);
    expect(run('guard-files.mjs', add('.env.local')).status).toBe(2);
    expect(run('guard-files.mjs', add(`apps/app/${SECRET}.example`)).status).toBe(0);
  });
});

describe('guard-files với Claude Code (hồi quy)', () => {
  it('đọc file secret thì chặn', () => {
    const r = run('guard-files.mjs', {
      tool_name: 'Read',
      tool_input: { file_path: `apps/app/${SECRET}` },
    });
    expect(r.status).toBe(2);
  });

  it('sửa file harness thì để luật ask của Claude xử lý, hook không chặn', () => {
    const r = run('guard-files.mjs', {
      tool_name: 'Write',
      tool_input: { file_path: '.claude/settings.json' },
    });
    expect(r.status).toBe(0);
  });

  it('golden fixture thì chặn', () => {
    const r = run('guard-files.mjs', {
      tool_name: 'Edit',
      tool_input: { file_path: 'packages/test-fixtures/golden/a.json' },
    });
    expect(r.status).toBe(2);
  });
});

describe('guard-bash', () => {
  const bash = (command) => run('guard-bash.mjs', { tool_name: 'Bash', tool_input: { command } });

  it.each([`cat apps/app/${SECRET}`, `git ${FORCE} origin task/x`, 'pnpm exec wrangler deploy'])(
    'chặn: %s',
    (cmd) => expect(bash(cmd).status).toBe(2),
  );

  it('nội dung heredoc ghi ra file không bị so khớp', () => {
    const cmd = `cat > notes.md <<'EOF'\nĐừng bao giờ git ${FORCE}\nEOF\necho xong`;
    expect(bash(cmd).status).toBe(0);
  });

  it('heredoc đưa vào trình thông dịch vẫn bị so khớp', () => {
    expect(bash(`bash <<'EOF'\ngit ${FORCE} origin main\nEOF`).status).toBe(2);
  });

  it('lệnh sau heredoc vẫn bị so khớp', () => {
    expect(bash(`cat > a.md <<EOF\nx\nEOF\ngit ${FORCE}`).status).toBe(2);
  });

  it('lệnh thường thì cho qua', () => {
    expect(bash('pnpm check').status).toBe(0);
  });
});

describe('.codex/hooks.json', () => {
  const config = JSON.parse(readFileSync(join(repoRoot, '.codex/hooks.json'), 'utf8')).hooks;
  const commandFor = (event, matcher) =>
    config[event].find((h) => h.matcher === matcher).hooks[0].command;

  it('matcher khớp đúng tên tool của Codex', () => {
    expect(config.PreToolUse.map((h) => h.matcher)).toEqual(['^Bash$', '^apply_patch$']);
    expect(config.PostToolUse.map((h) => h.matcher)).toEqual(['^apply_patch$']);
  });

  function shell(command, cwd, input) {
    const e = { ...process.env };
    delete e.CLAUDE_PROJECT_DIR;
    return spawnSync(command, {
      cwd,
      env: e,
      shell: true,
      input: JSON.stringify(input),
      encoding: 'utf8',
    });
  }

  it('chạy được từ thư mục con, tự tìm gốc repo', () => {
    const root = repo();
    cpSync(hooksDir, join(root, '.claude/hooks'), { recursive: true });
    const sub = join(root, 'apps/app/src');
    mkdirSync(sub, { recursive: true });
    const guard = commandFor('PreToolUse', '^apply_patch$');
    expect(shell(guard, sub, add('.github/x.yml')).status).toBe(2);
    expect(shell(guard, sub, add('apps/app/src/x.ts')).status).toBe(0);
    const bashGuard = commandFor('PreToolUse', '^Bash$');
    expect(
      shell(bashGuard, sub, { tool_name: 'Bash', tool_input: { command: `cat ${SECRET}` } }).status,
    ).toBe(2);
  });

  it('ngoài repo git hoặc thiếu file hook thì chặn (fail-closed)', () => {
    const guard = commandFor('PreToolUse', '^apply_patch$');
    const outside = realpathSync.native(mkdtempSync(join(tmpdir(), 'nogit-')));
    dirs.push(outside);
    const r = shell(guard, outside, add('src/x.ts'));
    expect(r.status).toBe(2);
    expect(r.stderr).toContain('[harness]');
    expect(shell(guard, repo(), add('src/x.ts')).status).toBe(2); // repo không có .claude/hooks
  });
});
