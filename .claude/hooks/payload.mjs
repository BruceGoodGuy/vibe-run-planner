// Chuẩn hoá input của hook cho Claude Code và Codex, cùng chính sách file dùng chung (T35).
//  - Claude: Read/Edit/Write/MultiEdit/NotebookEdit có `tool_input.file_path` (hoặc `notebook_path`).
//  - Codex: sửa file đi qua `apply_patch`, patch nằm ở `tool_input.command`; file lấy từ các header
//    `*** Add File:`, `*** Update File:`, `*** Delete File:`, `*** Move to:`.
// Guard bằng regex không phải ranh giới bảo mật tuyệt đối; khi không chắc thì chặn (fail-closed).
import { execFileSync } from 'node:child_process';
import { existsSync, realpathSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';

const PATCH_HEADER = /^[ \t]*\*\*\*[ \t]*(Add File|Update File|Delete File|Move to)[ \t]*:[ \t]*(.+?)[ \t]*$/gim;
const ACTION = { 'add file': 'add', 'update file': 'update', 'delete file': 'delete', 'move to': 'move' };

export const isPatchTool = (input) => input?.tool_name === 'apply_patch';
/** Loader trong `.codex/hooks.json` đặt biến này trước khi nạp hook. */
export const isCodex = (input) => isPatchTool(input) || process.env.RUN_PLANNER_AGENT === 'codex';
export const unlocked = () => process.env.RUN_PLANNER_ALLOW_PROTECTED === '1';

/** Lệnh shell có thể là chuỗi hoặc mảng đối số. */
export const commandText = (v) => (Array.isArray(v) ? v.map(String).join(' ') : typeof v === 'string' ? v : '');

/** Các file trong một patch, theo thứ tự xuất hiện. */
export function patchFiles(patch) {
  return [...String(patch ?? '').matchAll(PATCH_HEADER)].map((m) => ({ path: m[2], action: ACTION[m[1].toLowerCase()] }));
}

/**
 * `[{ path, action }]`; `action` là `read` | `write` (Claude) hoặc `add` | `update` | `delete` | `move` (Codex).
 * Trả `null` khi là `apply_patch` mà không đọc được file nào (dạng payload lạ): người gọi phải chặn.
 */
export function targetFiles(input) {
  const ti = input?.tool_input ?? {};
  if (isPatchTool(input)) {
    const raw = [ti.command, ti.input, ti.patch].find((v) => typeof v === 'string' || Array.isArray(v));
    const files = patchFiles(Array.isArray(raw) ? raw.map(String).join('\n') : raw);
    return files.length ? files : null;
  }
  const file = ti.file_path ?? ti.notebook_path;
  if (!file) return [];
  return [{ path: String(file), action: input?.tool_name === 'Read' ? 'read' : 'write' }];
}

// Dạng đường dẫn Windows có thể trỏ tới file khác với chữ trên bề mặt: `\\?\`, `\\.\`, luồng NTFS
// (`a.md::$DATA`), tên 8.3 (`CLAUDE~1`), thành phần kết thúc bằng dấu chấm hoặc khoảng trắng.
function isAmbiguousPath(p) {
  if (/^[\\/]{2}[?.][\\/]/.test(p)) return true;
  if (p.replace(/^[A-Za-z]:/, '').includes(':')) return true;
  return p.split(/[\\/]/).some((s) => /~\d/.test(s) || (s !== '.' && s !== '..' && /[. ]$/.test(s)));
}

// realpath của thư mục tổ tiên gần nhất đang tồn tại, nối phần chưa tồn tại vào (mở rộng 8.3, đúng hoa thường).
function realpathLoose(p) {
  const rest = [];
  let cur = p;
  while (!existsSync(cur)) {
    const parent = dirname(cur);
    if (parent === cur) return p;
    rest.unshift(basename(cur));
    cur = parent;
  }
  return join(realpathSync.native(cur), ...rest);
}

/** Đường dẫn tính từ gốc repo, dạng `a/b/c`; `null` khi đường dẫn có dạng mơ hồ (phải chặn). */
export function repoRelative(projectDir, input, path) {
  const base = input?.cwd ?? projectDir;
  if (isAmbiguousPath(path) || isAmbiguousPath(base)) return null;
  const abs = realpathLoose(resolve(base, path));
  return relative(realpathLoose(resolve(projectDir)), abs).split('\\').join('/');
}

export const isOutside = (rel) => rel === null || rel.startsWith('../') || rel === '..' || isAbsolute(rel);

// Claude có luật `ask` trong .claude/settings.json cho các file này; Codex không hỗ trợ `ask`, nên
// chặn cứng. Penn mở khoá bằng cách mở Codex với RUN_PLANNER_ALLOW_PROTECTED=1 (luật 3 AGENTS.md).
// So khớp trên chữ thường vì NTFS không phân biệt hoa thường.
export const PROTECTED = [
  /^\.github\//,
  // `.claude/`, `.codex/` ở mọi cấp: không cho dựng gốc repo giả ở thư mục con; `.git/` vì config git
  // (ví dụ `core.worktree`) đổi được hành vi của hook.
  /(^|\/)\.claude\//,
  /^\.agents\//,
  /(^|\/)\.codex\//,
  /(^|\/)\.git\//,
  /^agents\.md$/,
  /^claude\.md$/,
  /^docs\/plan-engine-spec\.md$/,
  /^scripts\/sync-harness\.mjs$/,
  /^scripts\/harness\//,
  /^packages\/db\/(src\/)?schema\//,
  /^apps\/app\/migrations\//,
  /^apps\/app\/wrangler\.jsonc$/,
  /^design\//,
];

const isSecretName = (name) =>
  !/\.example$/.test(name) && (/^\.dev\.vars/.test(name) || /^\.env(\.|$)/.test(name) || /\.(pem|key|p12)$/.test(name));

/** Lý do chặn một thao tác lên file, hoặc `null` nếu được phép. */
export function fileViolation(projectDir, input, { path, action }) {
  const rel = repoRelative(projectDir, input, path);
  if (rel === null) return `Đường dẫn dạng lạ (tên 8.3, luồng NTFS, \`\\\\?\\\`, dấu chấm cuối), chặn để an toàn: ${path}`;
  if (isCodex(input) && isOutside(rel)) return `Codex chỉ được sửa file trong repo: ${path}`;
  const key = rel.toLowerCase();
  const reading = action === 'read';

  if (isSecretName(basename(key))) {
    return `Không được ${reading ? 'đọc' : 'sửa'} file secret: ${rel}. Nếu cần biến mới, thêm tên biến vào \`.dev.vars.example\` và nhờ Penn điền giá trị.`;
  }
  if (reading) return null;

  if (/(^|\/)migrations\/.+\.sql$/.test(key)) {
    try {
      execFileSync('git', ['ls-files', '--error-unmatch', rel], { cwd: projectDir, stdio: 'ignore' });
      return `Migration đã commit thì không được sửa: ${rel}. Tạo migration mới bằng \`drizzle-kit generate\`.`;
    } catch {
      /* chưa commit: cho phép */
    }
  }
  if (/^packages\/test-fixtures\/golden\//.test(key)) {
    return `Golden fixture chỉ được cập nhật khi Penn đồng ý và đã tăng ENGINE_VERSION: ${rel}. Hãy hỏi Penn trước.`;
  }
  if (isCodex(input) && !unlocked() && PROTECTED.some((re) => re.test(key))) {
    return `File cần Penn cho phép trước khi sửa (luật 3 AGENTS.md): ${rel}. Hỏi Penn; khi Penn đồng ý, Penn mở lại Codex với RUN_PLANNER_ALLOW_PROTECTED=1.`;
  }
  return null;
}
