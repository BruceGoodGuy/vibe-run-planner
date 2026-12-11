import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough, Writable } from 'node:stream';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { updateGolden } from './golden-update.mjs';

const golden = (engineVersion, value = 1) => JSON.stringify({ engineVersion, value }) + '\n';

describe('cập nhật golden', () => {
  let expectedDir;
  let input;
  let output;
  let printed;

  beforeEach(() => {
    expectedDir = mkdtempSync(join(tmpdir(), 'run-planner-golden-test-'));
    input = new PassThrough();
    printed = '';
    output = new Writable({
      write(chunk, _encoding, done) {
        printed += chunk.toString();
        done();
      },
    });
  });

  afterEach(() => {
    rmSync(expectedDir, { recursive: true, force: true });
  });

  const stored = (id) => readFileSync(join(expectedDir, `${id}.json`), 'utf8');
  const save = (id, text) => writeFileSync(join(expectedDir, `${id}.json`), text);
  const run = (files, args = []) =>
    updateGolden({
      args,
      expectedDir,
      input,
      output,
      render: (dir) => {
        for (const [id, text] of Object.entries(files))
          writeFileSync(join(dir, `${id}.json`), text);
      },
    });

  it('bỏ qua file không phải tên golden hợp lệ', async () => {
    save('s1', golden(8));
    const update = run({ s1: golden(9), 'ghi-chu.txt': golden(9) }, ['--yes']);
    await expect(update).resolves.toBe(0);
    expect(stored('s1')).toBe(golden(9));
    expect(printed).not.toContain('ghi-chu');
  });

  it('không có thay đổi thì thoát thành công với --yes', async () => {
    save('s1', golden(8));
    await expect(run({ s1: golden(8) }, ['--yes'])).resolves.toBe(0);
    expect(stored('s1')).toBe(golden(8));
  });

  it.each([8, 7])('từ chối v%i dù có --yes, kể cả khi hồ sơ khác tăng version', async (version) => {
    save('s1', golden(8));
    save('s2', golden(8));
    await expect(run({ s1: golden(9), s2: golden(version, 2) }, ['--yes'])).resolves.toBe(1);
    expect(printed).toContain('s2');
    expect(printed).toContain('ENGINE_VERSION');
    expect(stored('s1')).toBe(golden(8));
    expect(stored('s2')).toBe(golden(8));
  });

  it.each([8, 9])('ngoài TTY phải truyền --yes khi engine ở v%i', async (version) => {
    save('s1', golden(8));
    await expect(run({ s1: golden(version) })).resolves.toBe(1);
    expect(printed).toContain('--yes');
    expect(stored('s1')).toBe(golden(8));
  });

  it('với --yes, cập nhật hồ sơ có version mới và thêm hồ sơ mới', async () => {
    save('s1', golden(8));
    await expect(run({ s1: golden(9), c1: golden(9, 2) }, ['--yes'])).resolves.toBe(0);
    expect(printed).toContain('s1');
    expect(printed).toContain('c1');
    expect(stored('s1')).toBe(golden(9));
    expect(stored('c1')).toBe(golden(9, 2));
  });

  it('hủy cả lượt ghi nếu fixture đã đổi trong lúc chờ xác nhận', async () => {
    input.isTTY = true;
    save('s1', golden(8));
    save('s2', golden(8));
    const update = run({ s1: golden(9), s2: golden(9) });
    save('s2', golden(10));
    input.end('y\n');
    await expect(update).rejects.toThrow('s2.json đã đổi');
    expect(stored('s1')).toBe(golden(8));
    expect(stored('s2')).toBe(golden(10));
  });

  it('từ chối ghi khi một lượt khác đang thay fixture', async () => {
    save('s1', golden(8));
    const staging = join(expectedDir, '.golden-update');
    mkdirSync(staging);
    const otherUpdate = join(staging, 's1.json.tmp');
    writeFileSync(otherUpdate, golden(9));
    await expect(run({ s1: golden(10) }, ['--yes'])).rejects.toMatchObject({ code: 'EEXIST' });
    expect(stored('s1')).toBe(golden(8));
    expect(readFileSync(otherUpdate, 'utf8')).toBe(golden(9));
  });

  it.each([
    ['', 1, 8],
    ['n', 1, 8],
    ['y', 0, 9],
  ])('TTY nhận %j và trả mã %i', async (answer, status, version) => {
    input.isTTY = true;
    save('s1', golden(8));
    const update = run({ s1: golden(9) });
    input.end(`${answer}\n`);
    await expect(update).resolves.toBe(status);
    expect(printed).toContain('[y/N]');
    expect(stored('s1')).toBe(golden(version));
  });
});
