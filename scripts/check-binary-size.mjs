#!/usr/bin/env node
// Chặn file nhị phân lớn mới vào repo (T36, chạy cả trên CI từ T37). Lịch sử git giữ file mãi mãi, gỡ ra phải force push (bị cấm).
// Xét file nhị phân mới hoặc đã đổi so với merge-base với origin/main, gồm cả file chưa commit.
// Thiếu merge-base thì báo lỗi trên CI và cảnh báo khi chạy local.
import { execFileSync } from 'node:child_process';
import { existsSync, openSync, readSync, closeSync, lstatSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const BINARY_LIMITS = { perFileBytes: 500 * 1024, totalBytes: 3 * 1024 * 1024 };
const BINARY_EXT =
  /\.(png|jpe?g|gif|webp|avif|bmp|ico|tiff?|heic|pdf|fit|zip|gz|tgz|7z|rar|mp4|mov|webm|mp3|wav|woff2?|ttf|otf|wasm|sqlite|db)$/i;

const git = (root, args) =>
  execFileSync('git', args, {
    cwd: root,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
    maxBuffer: 64 * 1024 * 1024, // diff rất lớn: tránh ENOBUFS (mặc định 1 MB)
  });

function looksBinary(path) {
  const fd = openSync(path, 'r');
  try {
    const buf = Buffer.alloc(8000);
    const n = readSync(fd, buf, 0, buf.length, 0);
    return buf.subarray(0, n).includes(0);
  } finally {
    closeSync(fd);
  }
}

/** Tên file do PR đặt được in ra log CI: escape ký tự điều khiển để không chèn được lệnh `::…::`. */
export const safePath = (p) =>
  [...p]
    .map((c) => {
      const code = c.charCodeAt(0);
      return code < 0x20 || code === 0x7f ? `\\x${code.toString(16).padStart(2, '0')}` : c;
    })
    .join('');

/** `{ base, files: [{ path, bytes }], errors: string[], warning?: string }` */
export function checkBinarySize(root, limits = BINARY_LIMITS) {
  let base;
  try {
    base = git(root, ['merge-base', 'HEAD', 'origin/main']).trim();
  } catch {
    return {
      base: null,
      files: [],
      errors: [],
      warning: 'Không tính được merge-base: cần origin/main và lịch sử Git có tổ tiên chung.',
    };
  }
  const paths = new Set();
  const isFile = (p) => existsSync(join(root, p)) && lstatSync(join(root, p)).isFile();
  // numstat ghi "-\t-" cho file git coi là nhị phân. Thêm file có đuôi nhị phân và file có byte 0
  // trong 8 KB đầu, vì `.gitattributes` (ví dụ `*.dat diff`) làm git coi file nhị phân là văn bản.
  // -z để tên file có ký tự lạ (kể cả xuống dòng) không bị bọc nháy; tách theo hai tab đầu tiên.
  const numstat = git(root, ['diff', '--numstat', '-z', '--no-renames', base]).split('\0');
  for (const entry of numstat) {
    const t1 = entry.indexOf('\t');
    const t2 = entry.indexOf('\t', t1 + 1);
    if (t1 < 0 || t2 < 0) continue;
    const [added, deleted, p] = [entry.slice(0, t1), entry.slice(t1 + 1, t2), entry.slice(t2 + 1)];
    if (!p) continue;
    if ((added === '-' && deleted === '-') || BINARY_EXT.test(p)) paths.add(p);
    else if (isFile(p) && looksBinary(join(root, p))) paths.add(p);
  }
  for (const p of git(root, ['ls-files', '--others', '--exclude-standard', '-z']).split('\0')) {
    if (p && isFile(p) && (BINARY_EXT.test(p) || looksBinary(join(root, p)))) paths.add(p);
  }
  const files = [...paths]
    .filter(isFile)
    .map((p) => ({ path: p, bytes: lstatSync(join(root, p)).size }))
    .sort((a, b) => b.bytes - a.bytes);
  // So bằng byte cho khỏi lẫn khi làm tròn (512.001 byte trông như "500 KB"); KB chỉ để dễ đọc giới hạn.
  const bytesText = (bytes) => `${bytes.toLocaleString('vi-VN')} byte`;
  const limitText = (bytes) =>
    `${bytesText(bytes)} (${Math.round(bytes / 1024).toLocaleString('vi-VN')} KB)`;
  const errors = files
    .filter((f) => f.bytes > limits.perFileBytes)
    .map(
      (f) =>
        `${safePath(f.path)}: ${bytesText(f.bytes)} > ${limitText(limits.perFileBytes)} mỗi file`,
    );
  const total = files.reduce((s, f) => s + f.bytes, 0);
  if (total > limits.totalBytes) {
    errors.push(
      `Tổng ${files.length} file nhị phân mới: ${bytesText(total)} > ${limitText(limits.totalBytes)} mỗi nhánh`,
    );
  }
  return { base, files, errors };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const root = git(process.cwd(), ['rev-parse', '--show-toplevel']).trim();
  const r = checkBinarySize(root);
  if (r.warning) {
    if (process.env.CI === 'true') {
      console.error(
        `Lỗi kiểm dung lượng file nhị phân trên CI: ${r.warning} Kiểm tra bước checkout.`,
      );
      process.exitCode = 1;
    } else {
      console.warn(`Cảnh báo: ${r.warning} Bỏ qua kiểm dung lượng file nhị phân.`);
    }
  } else if (r.errors.length) {
    console.error(
      [
        'File nhị phân quá lớn (AGENTS.md, Quy ước):',
        ...r.errors.map((e) => `  - ${e}`),
        'Cách xử lý: cắt ảnh chỉ còn vùng cần thiết, nén (`oxipng -o 4`, `pngquant`), bớt số ảnh, hoặc hỏi Penn.',
        'Nếu file liệt kê đã có trên main: `git fetch origin main` rồi chạy lại (origin/main ở máy đã cũ).',
      ].join('\n'),
    );
    process.exitCode = 1;
  } else {
    console.log(`OK: ${r.files.length} file nhị phân mới, trong ngưỡng.`);
  }
}
