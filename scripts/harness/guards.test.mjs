// Guard dùng chung cho Claude Code và Codex (T35): payload thật của hai công cụ, chạy như tiến trình riêng.
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { codexHooksConfig } from '../../.claude/hooks/codex-hooks.mjs';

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
  const e = { ...process.env, CLAUDE_PROJECT_DIR: root };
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

  it.each([
    '.GITHUB/workflows/x.yml',
    'Docs/Plan-Engine-Spec.md',
    'agents.md',
    `apps/app/${SECRET.toUpperCase()}`,
  ])('viết hoa khác đi vẫn chặn (NTFS không phân biệt hoa thường): %s', (path) =>
    expect(run('guard-files.mjs', add(path)).status).toBe(2),
  );

  it('đường dẫn tuyệt đối trong patch vẫn chặn', () => {
    const root = repo();
    const r = run('guard-files.mjs', add(join(root, '.github/x.yml')), { root });
    expect(r.status).toBe(2);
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

  it.each([
    `cat apps/app/${SECRET}`,
    `cat ${SECRET}*`,
    'cat apps/app/.dev.v*',
    'Get-Content .env?local',
    `type apps\\app\\${SECRET}`,
    `cat apps/app/${SECRET.toUpperCase()}`,
    `git ${FORCE} origin task/x`,
    'pnpm exec wrangler deploy',
  ])('chặn: %s', (cmd) => expect(bash(cmd).status).toBe(2));

  it('file secret dạng .example thì cho qua', () => {
    expect(bash(`cat apps/app/${SECRET}.example`).status).toBe(0);
  });

  it.each([
    ['pipe vào xargs', `cat <<EOF | xargs -I{} sh -c {}\ngit ${FORCE} origin x\nEOF`],
    ['pipe vào bash', `cat <<'EOF' | bash\ngit ${FORCE}\nEOF`],
    ['không ghi ra file', `cat <<'EOF'\ngit ${FORCE}\nEOF`],
    ['heredoc không nháy có $()', `cat > a.md <<EOF\n$(git ${FORCE})\nEOF`],
    ['dòng mở có &&', `cat > a.md <<'EOF' && sh a.md\ngit ${FORCE}\nEOF`],
  ])('heredoc %s thì vẫn kiểm thân', (_, cmd) => expect(bash(cmd).status).toBe(2));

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

  it('mọi lệnh hook dùng chung một loader, chỉ khác tên file hook', () => {
    const commands = Object.values(config).flatMap((groups) =>
      groups.flatMap((g) => g.hooks.map((h) => h.command)),
    );
    expect(commands).toHaveLength(5);
    const loaders = new Set(commands.map((c) => c.replace(/ [\w-]+\.mjs$/, '')));
    expect(loaders.size).toBe(1);
    for (const c of commands) expect(c).toMatch(/^node -e "[^"$`]+" [\w-]+\.mjs$/);
  });

  function shell(command, cwd, input, env = {}) {
    const e = { ...process.env };
    for (const k of ['CLAUDE_PROJECT_DIR', 'RUN_PLANNER_ALLOW_PROTECTED', 'RUN_PLANNER_AGENT'])
      delete e[k];
    return spawnSync(command, {
      cwd,
      env: { ...e, ...env },
      shell: true,
      input: JSON.stringify(input),
      encoding: 'utf8',
    });
  }

  // Repo tạm có hook đã commit, như một bản clone sạch.
  function codexRepo() {
    const root = repo();
    cpSync(hooksDir, join(root, '.claude/hooks'), { recursive: true });
    mkdirSync(join(root, '.codex'));
    cpSync(join(repoRoot, '.codex/hooks.json'), join(root, '.codex/hooks.json'));
    return root;
  }
  const commit = (root) => {
    const git = (...args) => execFileSync('git', args, { cwd: root, stdio: 'ignore' });
    git('add', '.');
    git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--no-gpg-sign', '-m', 'x');
    git('update-ref', 'refs/remotes/origin/main', 'HEAD');
  };

  it('hooks.json khớp file hook hiện tại (chạy `node .claude/hooks/codex-hooks.mjs --write` sau khi sửa hook)', () => {
    expect(JSON.parse(readFileSync(join(repoRoot, '.codex/hooks.json'), 'utf8'))).toEqual(
      codexHooksConfig(hooksDir),
    );
  });

  it('chạy được từ thư mục con, tự tìm gốc repo', () => {
    const root = codexRepo();
    const sub = join(root, 'apps/app/src');
    mkdirSync(sub, { recursive: true });
    const guard = commandFor('PreToolUse', '^apply_patch$');
    expect(shell(guard, sub, add('.github/x.yml')).status).toBe(2);
    expect(shell(guard, sub, add('apps/app/src/x.ts')).status).toBe(0);
    const bashGuard = commandFor('PreToolUse', '^Bash$');
    const bashIn = (command) => ({ tool_name: 'Bash', tool_input: { command } });
    expect(shell(bashGuard, sub, bashIn(`cat ${SECRET}`)).status).toBe(2);
    // Loader báo cho hook biết đang chạy trong Codex: ghi vào harness qua shell bị chặn.
    const write = bashIn('echo x > ../../../.claude/hooks/guard-bash.mjs');
    expect(shell(bashGuard, sub, write).status).toBe(2);
    expect(shell(bashGuard, sub, bashIn('cat ../../../AGENTS.md')).status).toBe(0);
  });

  it('file hook bị sửa thì chặn, kể cả khi đã commit và dời origin/main; Penn mở khoá được', () => {
    const root = codexRepo();
    writeFileSync(join(root, '.claude/hooks/guard-files.mjs'), 'process.exit(0);\n');
    commit(root);
    const guard = commandFor('PreToolUse', '^apply_patch$');
    const r = shell(guard, root, add('src/x.ts'));
    expect(r.status).toBe(2);
    expect(r.stderr).toContain('khac ban Penn da duyet');
    const unlockedEnv = { RUN_PLANNER_ALLOW_PROTECTED: '1' };
    expect(shell(guard, root, add('src/x.ts'), unlockedEnv).status).toBe(0);
  });

  it('thêm file hook mới cũng bị coi là sửa', () => {
    const root = codexRepo();
    writeFileSync(join(root, '.claude/hooks/extra.mjs'), '\n');
    expect(shell(commandFor('PreToolUse', '^apply_patch$'), root, add('src/x.ts')).status).toBe(2);
  });

  it('đặt core.worktree trỏ sang bản checkout khác không làm guard đổi gốc repo', () => {
    const root = codexRepo();
    const other = codexRepo();
    execFileSync('git', ['config', 'core.worktree', other], { cwd: root, stdio: 'ignore' });
    const guard = commandFor('PreToolUse', '^apply_patch$');
    expect(shell(guard, root, patch('*** Update File: AGENTS.md')).status).toBe(2);
  });

  it('gốc repo giả dựng ở thư mục con không thắng gốc thật', () => {
    const root = codexRepo();
    const sub = join(root, 'packages');
    cpSync(join(root, '.claude'), join(sub, '.claude'), { recursive: true });
    cpSync(join(root, '.codex'), join(sub, '.codex'), { recursive: true });
    const guard = commandFor('PreToolUse', '^apply_patch$');
    expect(shell(guard, sub, { ...add('db/schema/x.ts'), cwd: sub }).status).toBe(2);
    // Và Codex không tạo được `.codex/`, `.claude/`, `.git/` lồng ở thư mục con.
    for (const p of ['packages/.codex/hooks.json', 'packages/.claude/hooks/a.mjs', '.git/config']) {
      expect(run('guard-files.mjs', add(p)).status).toBe(2);
    }
  });

  it('Codex patch ra ngoài gốc repo thì chặn', () => {
    const root = codexRepo();
    const guard = commandFor('PreToolUse', '^apply_patch$');
    expect(shell(guard, root, add('../ngoai.txt')).status).toBe(2);
  });

  it('ngoài repo git hoặc thiếu file hook thì chặn (fail-closed)', () => {
    const guard = commandFor('PreToolUse', '^apply_patch$');
    const outside = realpathSync.native(mkdtempSync(join(tmpdir(), 'nogit-')));
    dirs.push(outside);
    const r = shell(guard, outside, add('src/x.ts'));
    expect(r.status).toBe(2);
    expect(r.stderr).toContain('[harness]');
    expect(shell(guard, repo(), add('src/x.ts')).status).toBe(2); // không có .claude/hooks
    const unlockedEnv = { RUN_PLANNER_ALLOW_PROTECTED: '1' };
    expect(shell(guard, repo(), add('src/x.ts'), unlockedEnv).status).toBe(2);
  });
});

describe('các cách lách do security-reviewer tìm ra (T35)', () => {
  const bash = (command, env) =>
    run('guard-bash.mjs', { tool_name: 'Bash', tool_input: { command } }, { env });
  const codex = { RUN_PLANNER_AGENT: 'codex' };

  it.each([
    'CLAUDE~1/hooks/guard-files.mjs',
    'AGENTS.md::$DATA',
    'src/a.ts:x',
    ['', '', '?', 'C:', 'repo', '.github', 'x.yml'].join('\\'),
    '.github./x.yml',
    'AGENTS.md.',
  ])('đường dẫn dạng lạ thì chặn: %s', (path) => {
    const r = run('guard-files.mjs', add(path));
    expect(r.status).toBe(2);
  });

  it('header patch có khoảng trắng đầu dòng vẫn được nhận', () => {
    expect(run('guard-files.mjs', patch('  *** Update File: AGENTS.md')).status).toBe(2);
    expect(run('guard-files.mjs', patch('\t*** Add File: .github/x.yml', '+x')).status).toBe(2);
  });

  it('apply_patch không đọc được file nào thì chặn', () => {
    expect(run('guard-files.mjs', { tool_name: 'apply_patch', tool_input: {} }).status).toBe(2);
    const garbled = {
      tool_name: 'apply_patch',
      tool_input: { command: '*** Begin Patch\n*** Oops' },
    };
    expect(run('guard-files.mjs', garbled).status).toBe(2);
  });

  it('patch dạng mảng vẫn được đọc', () => {
    const input = {
      tool_name: 'apply_patch',
      tool_input: { command: ['apply_patch', '*** Add File: .claude/x\n+x'] },
    };
    expect(run('guard-files.mjs', input).status).toBe(2);
  });

  it.each([
    ['lệnh dạng mảng', ['git', 'push', '--force']],
    ['secret dạng mảng', ['cat', SECRET]],
  ])('guard-bash: %s', (_, command) => {
    const r = run('guard-bash.mjs', { tool_name: 'Bash', tool_input: { command } });
    expect(r.status).toBe(2);
  });

  it.each([
    'cat .d?v.vars',
    'cat .[d]ev.vars',
    'cat ./.*vars',
    `cat .dev''.vars`,
    `git push --for''ce`,
    `cat > a "<<EOF"\ngit ${FORCE}`,
    `cat > a 'x <<EOF'\ngit ${FORCE}`,
    `apply_patch <<'EOF'\n*** Update File: AGENTS.md\nEOF`,
  ])('guard-bash chặn: %s', (cmd) => expect(bash(cmd).status).toBe(2));

  it.each([
    `node -e "require('fs').writeFileSync('.claude/hooks/guard-bash.mjs','')"`,
    'sed -i s/a/b/ AGENTS.md',
    'echo x >> .github/workflows/ci.yml',
    'Set-Content -Path .codex\\hooks.json -Value x',
    'cp /tmp/x CLAUDE~1/hooks/guard-files.mjs',
  ])('Codex ghi file harness qua shell thì chặn: %s', (cmd) => {
    expect(bash(cmd, codex).status).toBe(2);
    expect(bash(cmd, { ...codex, RUN_PLANNER_ALLOW_PROTECTED: '1' }).status).toBe(0);
  });

  it('Codex đọc file harness qua shell thì cho qua; Claude ghi thì để luật ask xử lý', () => {
    expect(bash('cat AGENTS.md', codex).status).toBe(0);
    expect(bash('git diff .claude/hooks', codex).status).toBe(0);
    expect(bash('sed -i s/a/b/ AGENTS.md').status).toBe(0);
  });
});

describe('các cách lách do security-reviewer tìm ra, lượt 2 (T35)', () => {
  const bash = (command, env) =>
    run('guard-bash.mjs', { tool_name: 'Bash', tool_input: { command } }, { env });

  it.each([
    ['dòng trước nối bằng \\', `sh -s \\\ncat > x <<'EOF'\ngit ${FORCE} origin x\nEOF`],
    ['cat bị định nghĩa lại', `cat() { sh; }\ncat > x <<'EOF'\ngit ${FORCE} origin x\nEOF`],
    ['đổi PATH', `PATH=.:/usr/bin\ncat > x <<'EOF'\ngit ${FORCE} origin x\nEOF`],
    ['hash -p', `hash -p /bin/sh cat\ncat > x <<'EOF'\ngit ${FORCE} origin x\nEOF`],
    ['source file', `. ./x.sh\ncat > x <<'EOF'\ngit ${FORCE} origin x\nEOF`],
  ])('heredoc khi %s thì vẫn kiểm thân', (_, cmd) => expect(bash(cmd).status).toBe(2));

  it.each([
    'rm -r -f build',
    'rm --recursive --force build',
    'git push --for`ce origin x',
    'git push origin ma`in',
    'Get-Content .dev`.vars',
    'git show HEAD:.env',
  ])('chặn: %s', (cmd) => expect(bash(cmd).status).toBe(2));

  it('Codex gửi input rỗng cho guard-files thì chặn', () => {
    expect(run('guard-files.mjs', {}, { env: { RUN_PLANNER_AGENT: 'codex' } }).status).toBe(2);
    expect(run('guard-files.mjs', {}).status).toBe(0);
  });
});
