// PreToolUse (Bash): chặn lệnh nguy hiểm, kể cả khi lọt qua permission rules
// (ví dụ lệnh lồng trong `bash -c` hoặc gọi bằng đường dẫn tuyệt đối).
import { readInput, block } from './_lib.mjs';

const input = readInput();
const cmd = String(input?.tool_input?.command ?? '');
const c = cmd.replace(/\s+/g, ' ');

const rules = [
  [/\brm\s+(-[a-z]*r[a-z]*f|-[a-z]*f[a-z]*r)\b/i, 'Không dùng `rm -rf`. Xoá từng file cụ thể hoặc hỏi Penn.'],
  [/\bwrangler\b.*\bdeploy\b/, 'Không deploy từ máy. CI tự deploy khi merge vào `main`.'],
  [/\bwrangler\b.*\bsecret\b/, 'Secret do Penn tự đặt bằng `wrangler secret put`. Hãy hướng dẫn Penn thay vì chạy.'],
  [/\bwrangler\b.*\bd1\b.*\b(execute|migrations apply)\b.*--remote\b/, 'Không đụng D1 production. Chỉ dùng `--local`.'],
  [/\bgit\s+push\b.*(--force|\s-f\b|--force-with-lease)/, 'Không force push.'],
  [/\bgit\s+push\b.*\b(main|master)\b/, 'Không push thẳng lên `main`. Làm trên nhánh `task/*` và mở PR.'],
  [/\bgit\s+(commit|push)\b.*--no-verify\b/, 'Không bỏ qua git hook (`--no-verify`).'],
  [/(^|[\s'"/=<>])\.(dev\.vars|env)(\.(?!example\b)[\w-]+)?(?=$|[\s'";|&>])/, 'Không đọc hoặc ghi file secret (`.dev.vars`, `.env*`). File `*.example` thì được.'],
  [/\b(curl|wget)\b[^|]*\|\s*(ba|z)?sh\b/, 'Không chạy script tải từ mạng qua pipe vào shell.'],
  [/\bsudo\b/, 'Không dùng sudo.'],
  [/\b(playwright|vitest)\b.*--(update-snapshots|-u\b)/, 'Cập nhật snapshot/fixture cần Penn đồng ý. Hỏi trước.'],
  [/\bchmod\s+-R\s+777\b/, 'Không mở quyền 777.'],
];

for (const [re, why] of rules) if (re.test(c)) block(`${why}\nLệnh bị chặn: ${cmd.slice(0, 200)}`);
process.exit(0);
