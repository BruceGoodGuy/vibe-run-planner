// PreToolUse (Bash): chặn lệnh nguy hiểm, kể cả khi lọt qua permission rules
// (ví dụ lệnh lồng trong `bash -c` hoặc gọi bằng đường dẫn tuyệt đối).
// Đây là lớp chặn theo chữ, best-effort: không thay được việc agent tự giữ luật 3 và 7.
import { readInput, block, projectDir } from './_lib.mjs';
import { commandText, fileViolation, isCodex, patchFiles, unlocked } from './payload.mjs';

const input = readInput();
const cmd = commandText(input?.tool_input?.command);
const deny = (why) => block(`${why}\nLệnh bị chặn: ${cmd.slice(0, 200)}`);

// Thân heredoc chỉ ghi ra file là dữ liệu, không phải lệnh: bỏ đi trước khi so khớp để không chặn nhầm
// nội dung có chữ như "push --force" (T35). Chỉ bỏ khi cả dòng mở khớp đúng dạng
// `cat > file <<'EOF'` hoặc `tee [-a] file <<'EOF'` (delimiter nháy đơn, không pipe, không ký tự lạ).
const OPEN_WRITE_ONLY = /^\s*(?:cat\s*>>?\s*[\w./-]+|tee\s+(?:-a\s+)?[\w./-]+)\s*<<-?\s*'(\w+)'\s*$/;
// Không bỏ gì khi `cat`/`tee` có thể đã bị định nghĩa lại (hàm, alias, PATH) hoặc có dòng nối bằng `\`.
const REDEFINES = /\\\r?\n|\b(?:cat|tee)\s*\(\s*\)|\bfunction\s+(?:cat|tee)\b|\b(?:alias|hash|enable|source|BASH_ENV)\b|\bPATH\+?=|(?:^|[;&|\s])\.\s/;
function stripHeredocs(text) {
  if (REDEFINES.test(text)) return text;
  const lines = text.split('\n');
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    out.push(lines[i]);
    const tag = OPEN_WRITE_ONLY.exec(lines[i])?.[1];
    if (!tag) continue;
    const end = lines.findIndex((l, j) => j > i && l.trim() === tag);
    if (end !== -1) i = end;
  }
  return out.join('\n');
}
// Bỏ nháy và ký tự escape của PowerShell/cmd để `--for''ce`, ``ma`in`` hay `.dev''.vars` không lọt.
const c = stripHeredocs(cmd).replace(/['"`^]/g, '').replace(/\s+/g, ' ');

const rules = [
  [/\brm\b(?=.*\s(?:-[a-z]*r|--recursive\b))(?=.*\s(?:-[a-z]*f|--force\b))/i, 'Không dùng `rm -rf`. Xoá từng file cụ thể hoặc hỏi Penn.'],
  [/\bwrangler\b.*\bdeploy\b/, 'Không deploy từ máy. CI tự deploy khi merge vào `main`.'],
  [/\bwrangler\b.*\bsecret\b/, 'Secret do Penn tự đặt bằng `wrangler secret put`. Hãy hướng dẫn Penn thay vì chạy.'],
  [/\bwrangler\b.*\bd1\b.*\b(execute|migrations apply)\b.*--remote\b/, 'Không đụng D1 production. Chỉ dùng `--local`.'],
  [/\bgit\s+push\b.*(--force|\s-f\b|--force-with-lease)/, 'Không force push.'],
  [/\bgit\s+push\b.*\b(main|master)\b/, 'Không push thẳng lên `main`. Làm trên nhánh `task/*` và mở PR.'],
  [/\bgit\s+(commit|push)\b.*--no-verify\b/, 'Không bỏ qua git hook (`--no-verify`).'],
  [/\b(curl|wget)\b[^|]*\|\s*(ba|z)?sh\b/, 'Không chạy script tải từ mạng qua pipe vào shell.'],
  [/\bsudo\b/, 'Không dùng sudo.'],
  [/\b(playwright|vitest)\b.*--(update-snapshots|-u\b)/, 'Cập nhật snapshot/fixture cần Penn đồng ý. Hỏi trước.'],
  [/\bchmod\s+-R\s+777\b/, 'Không mở quyền 777.'],
];
for (const [re, why] of rules) if (re.test(c)) deny(why);

// File secret: token bắt đầu bằng `.dev.v` hoặc `.env` (kể cả glob, chữ hoa), trừ `*.example`;
// và mọi glob trên dotfile (`.d?v.vars`, `./.*vars`).
const SECRET_HINT = 'Không đọc hoặc ghi file secret (`.dev.vars`, `.env*`). File `*.example` thì được.';
const SECRET_TOKEN = /(?:^|[\s/\\=<>,:])(\.(?:dev\.v|env)[^\s;|&>),]*)/gi;
for (const [, token] of c.matchAll(SECRET_TOKEN)) if (!/\.example$/i.test(token)) deny(SECRET_HINT);
if (/(?:^|[\s/\\=<>,])\.[^\s;|&>),/\\]*[*?[]/.test(c)) deny(`Không dùng glob trên file ẩn (dễ khớp file secret). ${SECRET_HINT}`);

// `apply_patch` gọi qua shell: áp đúng kiểm của guard-files.
if (/\bapply_patch\b/.test(cmd)) {
  for (const file of patchFiles(cmd)) {
    const why = fileViolation(projectDir, { ...input, tool_name: 'apply_patch' }, file);
    if (why) deny(why);
  }
}

// Codex không có `ask`: lệnh shell vừa nhắc tới file "phải hỏi" vừa có thao tác ghi thì chặn (best-effort).
if (isCodex(input) && !unlocked()) {
  const PROTECTED_MENTION =
    /(?:^|[\s=/\\,(<>:])(?:\.github|\.claude|\.agents|\.codex|agents\.md|claude\.md|docs[\\/]plan-engine-spec|scripts[\\/]sync-harness|scripts[\\/]harness|packages[\\/]db[\\/](?:src[\\/])?schema|migrations[\\/]|wrangler\.jsonc|design[\\/]|[\w.-]*~\d)/i;
  const WRITES =
    /(>|\b(?:sed\s+-i|perl\s+-[a-z]*i|tee|cp|mv|rm|del|erase|move|copy|ren|rename|mkdir|touch|ln|install|truncate|dd|chmod|set-content|add-content|out-file|new-item|remove-item|copy-item|move-item|rename-item|writefile\w*|appendfile\w*|rmsync|unlink\w*|createwritestream|open|git\s+(?:checkout|restore|reset|stash|apply|am|mv|rm|clean|switch)|patch|apply_patch)\b)/i;
  if (PROTECTED_MENTION.test(c) && WRITES.test(c)) {
    deny('Lệnh shell có vẻ ghi vào file cần Penn cho phép (luật 3 AGENTS.md: harness, `.github/`, spec, schema/migration, `wrangler.jsonc`, `design/`). Hỏi Penn; khi Penn đồng ý, Penn mở lại Codex với RUN_PLANNER_ALLOW_PROTECTED=1.');
  }
}
process.exit(0);
