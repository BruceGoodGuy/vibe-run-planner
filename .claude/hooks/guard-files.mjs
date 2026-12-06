// PreToolUse (Read|Edit|Write|MultiEdit): bảo vệ secret và migration đã commit.
import { execFileSync } from 'node:child_process';
import { relative, basename, resolve } from 'node:path';
import { readInput, block, projectDir } from './_lib.mjs';

const input = readInput();
const tool = input?.tool_name ?? '';
const file = input?.tool_input?.file_path ?? input?.tool_input?.notebook_path ?? '';
if (!file) process.exit(0);

const abs = resolve(projectDir, file);
const rel = relative(projectDir, abs).split('\\').join('/');
const name = basename(abs);

const isExample = /\.example$/.test(name);
if (!isExample && (/^\.dev\.vars/.test(name) || /^\.env(\.|$)/.test(name) || /\.(pem|key|p12)$/.test(name))) {
  block(`Không được ${tool === 'Read' ? 'đọc' : 'sửa'} file secret: ${rel}. Nếu cần biến mới, thêm tên biến vào \`.dev.vars.example\` và nhờ Penn điền giá trị.`);
}

if (tool !== 'Read' && /(^|\/)migrations\/.+\.sql$/.test(rel)) {
  try {
    execFileSync('git', ['ls-files', '--error-unmatch', rel], { cwd: projectDir, stdio: 'ignore' });
    block(`Migration đã commit thì không được sửa: ${rel}. Tạo migration mới bằng \`drizzle-kit generate\`.`);
  } catch {
    /* chưa commit: cho phép */
  }
}

if (tool !== 'Read' && /^packages\/test-fixtures\/golden\//.test(rel)) {
  block(`Golden fixture chỉ được cập nhật khi Penn đồng ý và đã tăng ENGINE_VERSION: ${rel}. Hãy hỏi Penn trước.`);
}
process.exit(0);
