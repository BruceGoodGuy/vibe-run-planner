// Sinh packages/domain/src/vdot/vdot-table.ts từ công thức Daniels & Gilbert (1979).
// Chạy: node scripts/generate-vdot-table.mjs   (Node ≥ 22.18 chạy thẳng file .ts)
//
// Vì sao sinh trước rồi lưu hằng số (T12, Penn duyệt 2026-12-07):
// - spec §2.1 yêu cầu bảng VDOT là hằng số trong code;
// - Math.exp chỉ "xấp xỉ theo cài đặt" trong ECMAScript: tính lúc chạy có thể lệch giữa runtime;
// - không chép bảng của sách (bản quyền, repo public): bảng do code tính từ công thức đã công bố.
// Với mỗi VDOT nguyên và mỗi cự ly, tìm thời gian đạt đúng VDOT đó, làm tròn tới giây.
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { argv, stdout } from 'node:process';
import { fileURLToPath } from 'node:url';
import { secondsFor } from '../packages/domain/src/vdot/daniels-gilbert.ts';

const VDOT_MIN = 30;
const VDOT_MAX = 85;

/** Cự ly chuẩn (mét). HM và marathon theo chuẩn World Athletics. */
const DISTANCES = [
  ['3K', 3000],
  ['5K', 5000],
  ['10K', 10000],
  ['15K', 15000],
  ['HM', 21097.5],
  ['M', 42195],
];

function render() {
  const rows = [];
  for (let vdot = VDOT_MIN; vdot <= VDOT_MAX; vdot += 1) {
    const times = DISTANCES.map(([, meters]) => Math.round(secondsFor(meters, vdot)));
    rows.push(`  [${vdot}, ${times.join(', ')}],`);
  }
  return `// FILE SINH TỰ ĐỘNG bởi scripts/generate-vdot-table.mjs. Không sửa tay.
// Nguồn: công thức Daniels & Gilbert (1979), "Oxygen Power" (src/vdot/daniels-gilbert.ts).
// Thời gian tính bằng giây, đã làm tròn. Bảng do app tính từ công thức đã công bố, không chép
// từ sách Daniels' Running Formula; vdot.test.ts đối chiếu với 31 điểm của VDOT O2 (vdot-o2-data.ts).

/** Cự ly chuẩn của bảng (mét), đúng thứ tự cột trong \`VDOT_TABLE\`. */
export const VDOT_DISTANCES_M = [${DISTANCES.map(([, m]) => m).join(', ')}] as const;

export type VdotDistanceM = (typeof VDOT_DISTANCES_M)[number];

export const VDOT_MIN = ${VDOT_MIN};
export const VDOT_MAX = ${VDOT_MAX};

/** Mỗi hàng: [VDOT, ${DISTANCES.map(([name]) => name).join(', ')}] (giây). */
export const VDOT_TABLE: readonly (readonly [number, ...number[]])[] = [
${rows.join('\n')}
];
`;
}

if (argv[1] === fileURLToPath(import.meta.url)) {
  const out = join(
    dirname(fileURLToPath(import.meta.url)),
    '..',
    'packages',
    'domain',
    'src',
    'vdot',
    'vdot-table.ts',
  );
  writeFileSync(out, render());
  stdout.write('Đã ghi ' + out + '\n');
}
