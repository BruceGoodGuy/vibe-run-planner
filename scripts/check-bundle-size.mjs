#!/usr/bin/env node
// Ngân sách hiệu năng (T32): JS tải lần đầu (script và modulepreload trong index.html) phải dưới
// 200 KB sau gzip. Màn khác tải khi mở (`apps/app/src/web/app/lazy-screens.ts`).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const BUDGET = 200 * 1024;
const client = join(import.meta.dirname, '..', 'apps', 'app', 'dist', 'client');
const html = readFileSync(join(client, 'index.html'), 'utf8');
const files = [...new Set(html.match(/\/assets\/[^"']+\.js/g) ?? [])];
if (files.length === 0) {
  console.error('Không thấy JS nào trong dist/client/index.html: hãy build trước.');
  process.exit(1);
}
let total = 0;
for (const file of files) total += gzipSync(readFileSync(join(client, file)), { level: 9 }).length;
const kb = (bytes) => `${(bytes / 1024).toFixed(1)} KB`;
if (total > BUDGET) {
  console.error(`JS tải lần đầu ${kb(total)} gzip, vượt ngân sách ${kb(BUDGET)}.`);
  process.exit(1);
}
console.log(`OK: JS tải lần đầu ${kb(total)} gzip (ngân sách ${kb(BUDGET)}).`);
