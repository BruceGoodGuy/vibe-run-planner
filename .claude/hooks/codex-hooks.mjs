// Sinh `.codex/hooks.json` (T35). Không phải hook; chạy tay sau khi sửa bất kỳ file nào trong .claude/hooks:
//   node .claude/hooks/codex-hooks.mjs --write
// Test `scripts/harness/guards.test.mjs` đỏ khi hooks.json lệch với file hook.
//
// Mọi hook của Codex chạy qua một loader `node -e`:
//  - tìm gốc repo bằng `git rev-parse` (mở Codex ở thư mục con vẫn được);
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
  const h = createHash('sha256');
  for (const n of readdirSync(dir).filter((n) => n.endsWith('.mjs')).sort()) {
    h.update(n + '\n' + readFileSync(join(dir, n), 'utf8').split('\r\n').join('\n') + '\n');
  }
  return h.digest('hex');
}

export function loader(digest) {
  const js =
    "const c=require('child_process'),u=require('url'),fs=require('fs'),p=process,f=function(m){p.stderr.write('[harness] '+m+'\\n');p.exit(2)};" +
    "let r;try{r=c.execFileSync('git',['rev-parse','--show-toplevel'],{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim()}" +
    "catch(e){f('Khong tim thay goc repo git, chan de an toan.')}" +
    "p.env.RUN_PLANNER_AGENT='codex';const d=r+'/.claude/hooks/';" +
    "if(p.env.RUN_PLANNER_ALLOW_PROTECTED!=='1'){let x='';try{const h=require('crypto').createHash('sha256');" +
    "fs.readdirSync(d).filter(function(n){return n.endsWith('.mjs')}).sort().forEach(function(n){h.update(n+'\\n'+fs.readFileSync(d+n,'utf8').split('\\r\\n').join('\\n')+'\\n')});x=h.digest('hex')}catch(e){}" +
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
