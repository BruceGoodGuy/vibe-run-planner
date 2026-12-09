// PreToolUse (Claude: Read|Edit|Write|MultiEdit; Codex: apply_patch): bảo vệ secret, migration đã
// commit, golden fixture, và (riêng Codex) các file "phải hỏi Penn" (T35). Chính sách ở payload.mjs.
import { block, projectDir, readInput } from './_lib.mjs';
import { fileViolation, isCodex, targetFiles } from './payload.mjs';

const input = readInput();
// Trong Codex, input rỗng hoặc thiếu tool_name là dạng lạ: chặn thay vì bỏ qua.
if (isCodex(input) && !input?.tool_name) block('Không đọc được input của hook. Chặn để an toàn.');
const files = targetFiles(input);
if (files === null) block('Không đọc được danh sách file trong patch (apply_patch). Chặn để an toàn.');

for (const file of files) {
  const why = fileViolation(projectDir, input, file);
  if (why) block(why);
}
process.exit(0);
