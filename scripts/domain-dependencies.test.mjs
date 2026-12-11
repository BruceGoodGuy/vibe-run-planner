import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stripVTControlCharacters } from 'node:util';
import { expect, it } from 'vitest';
import { spawnClean } from './harness/git-env.mjs';

const config = fileURLToPath(new URL('../.dependency-cruiser.cjs', import.meta.url));
const cli = fileURLToPath(
  new URL('../node_modules/dependency-cruiser/bin/dependency-cruiser.mjs', import.meta.url),
);

it('depcruise chặn test domain import db và cho phép import domain', () => {
  const root = mkdtempSync(join(tmpdir(), 'run-planner-domain-deps-'));
  const domainTest = 'packages/domain/src/probe.test.ts';
  const db = 'packages/db/src/index.ts';
  try {
    const files = {
      'tsconfig.json': '{}',
      'packages/domain/src/index.ts': 'export const domain = 1;',
      [db]: 'export const db = 0;',
      [domainTest]: `import { domain } from './index';
        import { db } from '../../db/src/index';
        export const value = domain + db;`,
    };
    for (const [file, content] of Object.entries(files)) {
      const path = join(root, file);
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, content);
    }

    const result = spawnClean(process.execPath, [cli, 'packages', '--config', config], {
      cwd: root,
      encoding: 'utf8',
    });
    const report = stripVTControlCharacters(result.stdout + result.stderr);
    expect(result.error).toBeUndefined();
    expect(result.status, report).toBe(1);
    expect(report).toContain(`domain-tests-restricted: ${domainTest} → ${db}`);
    expect(report).toContain('1 error');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
