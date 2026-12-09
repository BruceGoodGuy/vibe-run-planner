// PreToolUse (Claude: Read|Edit|Write|MultiEdit; Codex: apply_patch): bảo vệ secret, migration đã
// commit, golden fixture, và (riêng Codex) các file "phải hỏi Penn" (T35).
import { execFileSync } from 'node:child_process';
import { basename } from 'node:path';
import { block, projectDir, readInput } from './_lib.mjs';
import { isPatchTool, repoRelative, targetFiles } from './payload.mjs';

const input = readInput();
const codex = isPatchTool(input);

// Claude có luật `ask` trong .claude/settings.json cho các file này; Codex không hỗ trợ `ask`, nên
// chặn cứng. Penn mở khoá bằng cách mở Codex với RUN_PLANNER_ALLOW_PROTECTED=1 (luật 3 AGENTS.md).
const PROTECTED = [
  /^\.github\//,
  /^\.claude\//,
  /^\.agents\//,
  /^\.codex\//,
  /^AGENTS\.md$/,
  /^CLAUDE\.md$/,
  /^docs\/plan-engine-spec\.md$/,
  /^scripts\/sync-harness\.mjs$/,
  /^scripts\/harness\//,
  /^packages\/db\/(src\/)?schema\//,
  /^apps\/app\/migrations\//,
  /^apps\/app\/wrangler\.jsonc$/,
  /^design\//,
];
const unlocked = process.env.RUN_PLANNER_ALLOW_PROTECTED === '1';

for (const { path, action } of targetFiles(input)) {
  const rel = repoRelative(projectDir, input, path);
  const name = basename(rel);
  const reading = action === 'read';

  const isExample = /\.example$/.test(name);
  if (!isExample && (/^\.dev\.vars/.test(name) || /^\.env(\.|$)/.test(name) || /\.(pem|key|p12)$/.test(name))) {
    block(`Không được ${reading ? 'đọc' : 'sửa'} file secret: ${rel}. Nếu cần biến mới, thêm tên biến vào \`.dev.vars.example\` và nhờ Penn điền giá trị.`);
  }
  if (reading) continue;

  if (/(^|\/)migrations\/.+\.sql$/.test(rel)) {
    let committed = false;
    try {
      execFileSync('git', ['ls-files', '--error-unmatch', rel], { cwd: projectDir, stdio: 'ignore' });
      committed = true;
    } catch {
      /* chưa commit: cho phép */
    }
    if (committed) block(`Migration đã commit thì không được sửa: ${rel}. Tạo migration mới bằng \`drizzle-kit generate\`.`);
  }

  if (/^packages\/test-fixtures\/golden\//.test(rel)) {
    block(`Golden fixture chỉ được cập nhật khi Penn đồng ý và đã tăng ENGINE_VERSION: ${rel}. Hãy hỏi Penn trước.`);
  }

  if (codex && !unlocked && PROTECTED.some((re) => re.test(rel))) {
    block(`File cần Penn cho phép trước khi sửa (luật 3 AGENTS.md): ${rel}. Hỏi Penn; khi Penn đồng ý, Penn mở lại Codex với RUN_PLANNER_ALLOW_PROTECTED=1.`);
  }
}
process.exit(0);
