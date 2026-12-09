// Sinh `.codex/hooks.json` (T35). Không phải hook; chạy tay sau khi sửa bất kỳ file nào trong .claude/hooks:
//   node .claude/hooks/codex-hooks.mjs --write
// Test `scripts/harness/guards.test.mjs` đỏ khi hooks.json lệch với file hook.
//
// Mọi hook của Codex chạy qua một loader `node -e`:
//  - tìm gốc repo bằng cách đi ngược lên từ cwd (mở Codex ở thư mục con vẫn được), truyền qua RUN_PLANNER_ROOT;
//  - đặt RUN_PLANNER_AGENT=codex cho hook biết đang chạy trong Codex;
//  - so SHA-256 của các file .claude/hooks/*.mjs với hash ghi cứng ở đây. Codex buộc duyệt lại khi
//    hooks.json đổi, nên agent không thể sửa file hook rồi tự cập nhật hash mà Penn không biết;
//  - lỗi gì cũng exit 2 (chặn), không âm thầm bỏ qua.
// JS của loader chỉ dùng nháy đơn, không `$`, không backtick, để chạy như nhau trong bash, PowerShell, cmd.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Hash nội dung các file .mjs trong thư mục hook (bỏ khác biệt CRLF/LF). Loader tính y hệt. */
export function hooksDigest(dir) {
  const files = readdirSync(dir)
    .filter((n) => n.endsWith('.mjs'))
    .sort()
    .map((n) => [n, readFileSync(join(dir, n), 'utf8').split('\r\n').join('\n')]);
  return createHash('sha256').update(JSON.stringify(files)).digest('hex');
}

// Gốc repo: thư mục tổ tiên xa nhất của cwd (để bản giả dựng ở thư mục con không thắng) có cả `.codex/hooks.json` và `.claude/hooks/`. Không hỏi git,
// vì `core.worktree` trong `.git/config` (agent ghi được) đổi được kết quả của `git rev-parse`.
export function loader(digest) {
  const js =
    "const u=require('url'),fs=require('fs'),P=require('path'),p=process,f=function(m){p.stderr.write('[harness] '+m+'\\n');p.exit(2)};" +
    "let r='',k=p.cwd();for(;;){if(fs.existsSync(P.join(k,'.codex','hooks.json'))&&fs.existsSync(P.join(k,'.claude','hooks')))r=k;const q=P.dirname(k);if(q===k)break;k=q}" +
    "if(!r)f('Khong tim thay goc repo (thu muc co .codex/hooks.json), chan de an toan.');" +
    "p.env.RUN_PLANNER_AGENT='codex';p.env.RUN_PLANNER_ROOT=r;const d=P.join(r,'.claude','hooks')+P.sep;" +
    "if(p.env.RUN_PLANNER_ALLOW_PROTECTED!=='1'){let x='';try{" +
    "const a=fs.readdirSync(d).filter(function(n){return n.endsWith('.mjs')}).sort().map(function(n){return [n,fs.readFileSync(d+n,'utf8').split('\\r\\n').join('\\n')]});" +
    "x=require('crypto').createHash('sha256').update(JSON.stringify(a)).digest('hex')}catch(e){}" +
    `if(x!=='${digest}')f('File trong .claude/hooks khac ban Penn da duyet trong .codex/hooks.json. Hoi Penn; neu Penn dang cho sua harness thi Penn mo Codex voi RUN_PLANNER_ALLOW_PROTECTED=1.')}` +
    "import(u.pathToFileURL(d+p.argv[1]).href).catch(function(e){f('Loi hook '+p.argv[1]+': '+e.message)})";
  if (/["$`]/.test(js)) throw new Error('loader không được có nháy kép, $ hay backtick');
  return js;
}

export function codexHooksConfig(dir) {
  const js = loader(hooksDigest(dir));
  const cmd = (hook, extra = {}) => ({ type: 'command', command: `node -e "${js}" ${hook}`, ...extra });
  return {
    hooks: {
      SessionStart: [{ matcher: 'startup|resume|clear|compact', hooks: [cmd('session-context.mjs')] }],
      PreToolUse: [
        { matcher: '^Bash$', hooks: [cmd('guard-bash.mjs')] },
        { matcher: '^apply_patch$', hooks: [cmd('guard-files.mjs')] },
      ],
      PostToolUse: [{ matcher: '^apply_patch$', hooks: [cmd('format.mjs')] }],
      Stop: [{ hooks: [cmd('stop-gate.mjs', { timeout: 300 })] }],
    },
  };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1] && process.argv.includes('--write')) {
  const dir = dirname(fileURLToPath(import.meta.url));
  const out = join(dir, '../../.codex/hooks.json');
  writeFileSync(out, JSON.stringify(codexHooksConfig(dir), null, 2) + '\n');
  console.log(`Đã ghi ${out}`);
}
