#!/usr/bin/env node
// Sinh lớp vỏ Codex (.agents/skills, .codex/agents) từ nguồn .claude/ (T34).
//   node scripts/sync-harness.mjs          ghi lại các file sinh ra, xoá file thừa
//   node scripts/sync-harness.mjs --check  chỉ kiểm; lệch thì thoát mã 1 (chạy trong pnpm check)
import { mkdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { diffPlan, isDeletable, planSync } from './harness/lib.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const plan = planSync(root);

if (process.argv.includes('--check')) {
  const issues = diffPlan(root, plan);
  if (issues.length) {
    console.error(
      `Harness lệch với nguồn (${issues.length}). Sửa nguồn trong .claude/ hoặc AGENTS.md rồi chạy \`pnpm harness:sync\`:`,
    );
    for (const i of issues) console.error(`  - ${i.message}`);
    process.exit(1);
  }
  console.log(`OK: harness khớp nguồn (${plan.size} file sinh ra).`);
  process.exit(0);
}

for (const issue of diffPlan(root, plan)) {
  if (issue.kind !== 'extra') continue;
  // Chỉ xoá file nằm hẳn trong .agents/skills hoặc .codex/agents.
  if (!isDeletable(root, issue.path))
    throw new Error(`Không xoá file ngoài thư mục sinh ra: ${issue.path}`);
  unlinkSync(join(root, issue.path));
  console.log(`xoá ${issue.path}`);
}
for (const [path, content] of plan) {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), content);
}
const left = diffPlan(root, plan);
if (left.length) {
  console.error('Đã sinh lại nhưng nội dung vẫn vi phạm (sửa ở nguồn):');
  for (const i of left) console.error(`  - ${i.message}`);
  process.exit(1);
}
console.log(`Đã sinh ${plan.size} file cho Codex.`);
