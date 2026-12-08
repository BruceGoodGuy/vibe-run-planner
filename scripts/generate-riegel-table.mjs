// Sinh packages/domain/src/goal/riegel-factors.ts: hệ số Riegel (D2/D1)^1,07 cho mọi cặp cự ly chuẩn.
// Chạy: node scripts/generate-riegel-table.mjs   (Node ≥ 22.18 chạy thẳng file .ts)
//
// Nguồn: Riegel PS 1981 (dạng công thức); số mũ 1,07 theo Vickers & Vertosick 2016, đã kiểm trên
// người chạy giải trí (spec §3.1, §9; Penn duyệt 2026-12-08 ở T13).
// Math.pow chỉ chạy ở đây: ECMAScript cho phép Math.pow xấp xỉ khác nhau giữa các engine, nên
// code chạy chỉ nhân với hệ số đã lưu (quyết định T13, cùng lý do với bảng VDOT ở T12).
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { argv, stdout } from 'node:process';
import { fileURLToPath } from 'node:url';
import { VDOT_DISTANCES_M } from '../packages/domain/src/vdot/vdot-table.ts';

const RIEGEL_EXPONENT = 1.07;
/** 12 chữ số thập phân: sai số < 1e-12 × hệ số, không đổi kết quả làm tròn tới giây. */
const DIGITS = 12;

function render() {
  const rows = VDOT_DISTANCES_M.map((from) =>
    VDOT_DISTANCES_M.map((to) => Number(((to / from) ** RIEGEL_EXPONENT).toFixed(DIGITS))),
  );
  return `// FILE SINH TỰ ĐỘNG bởi scripts/generate-riegel-table.mjs. Không sửa tay.
// Nguồn: Riegel PS 1981 (dạng công thức); số mũ theo Vickers & Vertosick 2016 (spec §3.1).
// Hệ số (D2/D1)^${RIEGEL_EXPONENT}, làm tròn ${DIGITS} chữ số thập phân.

export const RIEGEL_EXPONENT = ${RIEGEL_EXPONENT};

/** \`RIEGEL_FACTORS[i][j]\`: nhân thời gian ở \`VDOT_DISTANCES_M[i]\` ra thời gian ở \`VDOT_DISTANCES_M[j]\`. */
export const RIEGEL_FACTORS: readonly (readonly number[])[] = [
${rows.map((r) => `  [${r.join(', ')}],`).join('\n')}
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
    'goal',
    'riegel-factors.ts',
  );
  writeFileSync(out, render());
  stdout.write('Đã ghi ' + out + '\n');
}
