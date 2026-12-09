// T36: domain (kể cả file test) không được dùng module Node, theo cấu hình ESLint thật của repo.
// Hai luật cần kiểm không cần thông tin kiểu, nên tắt lint có kiểu và lint chuỗi, không ghi file tạm.
import { ESLint } from 'eslint';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import tseslint from 'typescript-eslint';
import { describe, expect, it } from 'vitest';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const eslint = new ESLint({ cwd: root, overrideConfig: tseslint.configs.disableTypeChecked });
const lint = async (rel, code) => {
  const [r] = await eslint.lintText(code, { filePath: join(root, rel) });
  return r.messages.map((m) => m.ruleId ?? m.message);
};
const BAD = `/// <reference types="node" />\nimport { readFileSync } from 'node:fs';\nimport { createRequire } from 'module';\nimport zlib from 'zlib';\nexport const a = [readFileSync, createRequire, zlib];\n`;

describe('lint domain', { timeout: 60_000 }, () => {
  it.each(['packages/domain/src/goal/x.test.ts', 'packages/domain/src/goal/x.ts'])(
    'chặn module Node và /// reference types="node" trong %s',
    async (rel) => {
      const ids = await lint(rel, BAD);
      expect(ids.filter((id) => id === 'no-restricted-imports')).toHaveLength(3);
      expect(ids).toContain('@typescript-eslint/triple-slash-reference');
    },
  );

  it('file ngoài domain thì không bị luật này chặn', async () => {
    const ids = await lint(
      'packages/ui/src/x.ts',
      `import { readFileSync } from 'node:fs';\nexport const a = readFileSync;\n`,
    );
    expect(ids).not.toContain('no-restricted-imports');
  });
});
