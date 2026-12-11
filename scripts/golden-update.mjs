import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { cleanGitEnv, spawnClean } from './harness/git-env.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const expectedDir = join(root, 'packages/test-fixtures/src/golden/expected');
const GOLDEN_FILE = /^[a-z0-9-]+\.json$/;

function render(dir) {
  const vitest = fileURLToPath(new URL('vitest.mjs', import.meta.resolve('vitest/package.json')));
  const child = spawnClean(process.execPath, [vitest, 'run', '--project', 'golden'], {
    cwd: root,
    env: cleanGitEnv(process.env, { GOLDEN_OUT: dir }),
    stdio: 'inherit',
  });
  if (child.error) throw child.error;
  if (child.status !== 0) throw new Error('Không sinh được golden.');
}

function version(text) {
  const { engineVersion } = JSON.parse(text);
  if (!Number.isSafeInteger(engineVersion) || engineVersion < 1) {
    throw new Error('Golden thiếu ENGINE_VERSION hợp lệ.');
  }
  return engineVersion;
}

function readStored(target) {
  try {
    return readFileSync(target, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

function replaceChangedFiles(expectedDir, changes) {
  // Chỉ một lượt được ghi. Dựng đủ file tạm trên cùng ổ trước khi thay từng JSON.
  // Lượt trước bị ngắt (Ctrl+C) để lại thư mục này thì xoá tay rồi chạy lại.
  const staging = join(expectedDir, '.golden-update');
  mkdirSync(staging);
  try {
    const pending = changes.map((change) => ({
      ...change,
      temporary: join(staging, `${change.filename}.tmp`),
    }));
    for (const { fresh, temporary } of pending) writeFileSync(temporary, fresh);
    for (const { filename, target, stored } of pending) {
      if (readStored(target) !== stored) {
        throw new Error(`${filename} đã đổi trong lúc chờ. Chạy lại pnpm golden:update.`);
      }
    }
    for (const { temporary, target } of pending) renameSync(temporary, target);
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
}

export async function updateGolden({ args, expectedDir, render, input, output }) {
  if (args.some((arg) => arg !== '--yes')) {
    output.write('Cách dùng: pnpm golden:update [--yes]\n');
    return 1;
  }

  const dir = mkdtempSync(join(tmpdir(), 'run-planner-golden-'));
  try {
    render(dir);
    const changes = [];
    const blocked = [];
    for (const filename of readdirSync(dir).filter((name) => GOLDEN_FILE.test(name))) {
      const target = join(expectedDir, filename);
      const fresh = readFileSync(join(dir, filename), 'utf8');
      const stored = readStored(target);
      if (fresh === stored) continue;
      changes.push({ filename, target, fresh, stored });
      const nextVersion = version(fresh);
      const currentVersion = stored === null ? null : version(stored);
      output.write(`${filename}: ${currentVersion ?? 'mới'} → ${nextVersion}\n`);
      if (currentVersion !== null && nextVersion <= currentVersion) blocked.push(filename);
    }

    if (blocked.length > 0) {
      output.write(`Cần tăng ENGINE_VERSION trước khi cập nhật: ${blocked.join(', ')}\n`);
      return 1;
    }
    const confirmed = args.includes('--yes');
    if (!confirmed && !input.isTTY) {
      output.write('Ngoài TTY cần truyền --yes để xác nhận cập nhật.\n');
      return 1;
    }
    if (changes.length === 0) {
      output.write('Golden đã khớp với engine.\n');
      return 0;
    }
    if (!confirmed) {
      const terminal = createInterface({ input, output });
      try {
        const answer = await terminal.question('Cập nhật golden? [y/N] ');
        if (answer.trim().toLowerCase() !== 'y') return 1;
      } finally {
        terminal.close();
      }
    }

    replaceChangedFiles(expectedDir, changes);
    return 0;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    process.exitCode = await updateGolden({
      args: process.argv.slice(2),
      expectedDir,
      render,
      input: process.stdin,
      output: process.stdout,
    });
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
