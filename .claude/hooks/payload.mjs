// Chuẩn hoá input của hook cho Claude Code và Codex (T35): trả về các file mà thao tác chạm tới.
//  - Claude: Read/Edit/Write/MultiEdit/NotebookEdit có `tool_input.file_path` (hoặc `notebook_path`).
//  - Codex: sửa file đi qua `apply_patch`, patch nằm ở `tool_input.command`; file lấy từ các header
//    `*** Add File:`, `*** Update File:`, `*** Delete File:`, `*** Move to:`.
import { relative, resolve } from 'node:path';

const PATCH_HEADER = /^\*\*\* (Add File|Update File|Delete File|Move to): (.+?)\s*$/gm;
const ACTION = { 'Add File': 'add', 'Update File': 'update', 'Delete File': 'delete', 'Move to': 'move' };

export const isPatchTool = (input) => input?.tool_name === 'apply_patch';

/** Các file trong một patch của Codex, theo thứ tự xuất hiện. */
export function patchFiles(patch) {
  return [...String(patch ?? '').matchAll(PATCH_HEADER)].map((m) => ({ path: m[2], action: ACTION[m[1]] }));
}

/** `[{ path, action }]`; `action` là `read` | `write` (Claude) hoặc `add` | `update` | `delete` | `move` (Codex). */
export function targetFiles(input) {
  const ti = input?.tool_input ?? {};
  if (isPatchTool(input)) {
    const patch = [ti.command, ti.input, ti.patch].find((v) => typeof v === 'string') ?? '';
    return patchFiles(patch);
  }
  const file = ti.file_path ?? ti.notebook_path;
  if (!file) return [];
  return [{ path: String(file), action: input?.tool_name === 'Read' ? 'read' : 'write' }];
}

/** Đường dẫn tính từ gốc repo, dạng `a/b/c`. Patch của Codex tính từ cwd của phiên. */
export function repoRelative(projectDir, input, path) {
  const abs = resolve(input?.cwd ?? projectDir, path);
  return relative(projectDir, abs).split('\\').join('/');
}
