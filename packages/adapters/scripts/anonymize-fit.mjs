// Ẩn danh file FIT thật để làm file mẫu (T10). Chạy trên máy, không đọc gì ngoài file đầu vào:
//   pnpm fit:anonymize <file-gốc.fit> <file-ra.fit> [ngày-giả, mặc định 2030-01-07]
// Giờ trong ngày (UTC) giữ nguyên, chỉ đổi ngày.
import { readFileSync, writeFileSync } from 'node:fs';
import { Decoder, Stream } from '@garmin/fitsdk';
import { anonymizeFit } from '../src/fit/anonymize-fit.ts';

const [input, output, day = '2030-01-07'] = process.argv.slice(2);
if (input === undefined || output === undefined || !/^\d{4}-\d{2}-\d{2}$/u.test(day)) {
  console.error('Cách dùng: pnpm fit:anonymize <file-gốc.fit> <file-ra.fit> [YYYY-MM-DD]');
  process.exit(1);
}

const original = new Uint8Array(readFileSync(input));
const { messages } = new Decoder(Stream.fromByteArray(original)).read();
const start = messages.sessionMesgs?.[0]?.startTime;
if (!(start instanceof Date)) {
  console.error('File không có session.');
  process.exit(1);
}
const startAt = new Date(`${day}T${start.toISOString().slice(11)}`);

const { bytes, kept, keptFields } = anonymizeFit(original, startAt);
writeFileSync(output, bytes);
console.log(`Đã ghi ${output}: ${String(bytes.byteLength)} byte, bắt đầu ${startAt.toISOString()}`);
console.log('Message giữ lại:', kept);
console.log('Trường còn lại trong file ra:');
for (const [name, fields] of Object.entries(keptFields))
  console.log(`  ${name}: ${fields.join(', ')}`);
