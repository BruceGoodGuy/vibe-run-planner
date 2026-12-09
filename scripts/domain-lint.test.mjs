// T36: domain (kể cả file test) không được dùng module Node, theo cấu hình ESLint thật của repo.
// Lint có kiểu cần file nằm trong tsconfig, nên ghi file thử tạm vào package rồi xoá ngay.
import { ESLint } from 'eslint';
import { rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const eslint = new ESLint({ cwd: root });
const BAD = `/// <reference types="node" />\nimport { readFileSync } from 'node:fs';\nexport const a = readFileSync;\n`;

async function ruleIds(rel, code) {
  const file = join(root, rel);
  writeFileSync(file, code);
  try {
    const [r] = await eslint.lintFiles([file]);
    return r.messages.map((m) => m.ruleId ?? m.message);
  } finally {
    rmSync(file, { force: true });
  }
}

// Lint có kiểu khởi động chậm khi chạy song song với các project khác.
describe('lint domain', { timeout: 60_000 }, () => {
  // File thử không đặt tên `.test.ts` để Vitest không nhặt nhầm; với file test thì kiểm cấu hình áp vào.
  it('chặn node:fs và /// reference types="node" trong file domain', async () => {
    const ids = await ruleIds(`packages/domain/src/__lint-probe-${process.pid}.ts`, BAD);
    expect(ids).toContain('no-restricted-imports');
    expect(ids).toContain('@typescript-eslint/triple-slash-reference');
  });

  it('luật cũng áp cho file test của domain', async () => {
    const config = await eslint.calculateConfigForFile(
      join(root, 'packages/domain/src/goal/goal.test.ts'),
    );
    expect(config.rules['no-restricted-imports'][0]).toBe(2);
    expect(config.rules['@typescript-eslint/triple-slash-reference'][0]).toBe(2);
  });

  it('file ngoài domain thì không bị luật này chặn', async () => {
    const ids = await ruleIds(
      `scripts/__lint-probe-${process.pid}.mjs`,
      `import { readFileSync } from 'node:fs';\nexport const a = readFileSync;\n`,
    );
    expect(ids).not.toContain('no-restricted-imports');
  });
});
