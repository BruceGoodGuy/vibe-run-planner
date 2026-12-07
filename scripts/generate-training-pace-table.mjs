// Sinh packages/domain/src/vdot/training-pace-table.ts: pace tập E/M/T/I theo VDOT nguyên.
// Chạy: node scripts/generate-training-pace-table.mjs   (Node ≥ 22.18 chạy thẳng file .ts)
//
// Quy tắc (T12, Penn duyệt 2026-12-07), suy từ 31 điểm của máy tính VDOT O2 (vdot-o2-data.ts):
// - VDOT ≥ 40: theo % VO2max của công thức Daniels & Gilbert, khớp VDOT O2 trong ±2 s/km:
//   E chậm 62,1%, E nhanh 70,15%, T 88%, I 97,25%.
// - VDOT < 40: VDOT O2 cho pace E/T/I nhanh hơn công thức (tới 46 s/km ở VDOT 28,5) và không theo
//   một % cố định, nên nội suy tuyến tính giữa các điểm VDOT O2 (28,5 … 40,0).
// - M: pace marathon tương đương của chính VDOT đó (khớp VDOT O2 ±1 s ở mọi điểm).
// - R không nằm trong bảng: R = I − 15 s/km (6 s mỗi 400 m), đúng ở cả 31 điểm VDOT O2.
// Lưu số 0,1 s để code chạy chỉ cần + − × ÷ (không Math.sqrt/Math.exp lúc chạy).
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { argv, stdout } from 'node:process';
import { fileURLToPath } from 'node:url';
import { paceAtFraction, secondsFor } from '../packages/domain/src/vdot/daniels-gilbert.ts';
import { VDOT_O2_POINTS } from '../packages/domain/src/vdot/vdot-o2-data.ts';

/** Thấp hơn VDOT_MIN một bậc: dải T/M/I/R của VDOT 30 cần pace ở VDOT 29. */
const PACE_VDOT_MIN = 29;
const PACE_VDOT_MAX = 85;
const FORMULA_FROM_VDOT = 40;
export const FRACTIONS = { easySlow: 0.621, easyFast: 0.7015, threshold: 0.88, interval: 0.9725 };

/** Điểm neo VDOT O2 cho vùng thấp: VDOT ≤ 40, mỗi VDOT một điểm (lấy điểm đầu nếu trùng). */
function lowAnchors() {
  const seen = new Set();
  return VDOT_O2_POINTS.filter((p) => p.vdot <= FORMULA_FROM_VDOT)
    .toSorted((a, b) => a.vdot - b.vdot)
    .filter((p) => (seen.has(p.vdot) ? false : (seen.add(p.vdot), true)))
    .map((p) => ({
      vdot: p.vdot,
      easySlow: p.paceS[0],
      easyFast: p.paceS[1],
      threshold: p.paceS[3],
      interval: p.paceS[4],
    }));
}

function fromAnchors(anchors, vdot, key) {
  for (let i = 1; i < anchors.length; i += 1) {
    const lo = anchors[i - 1];
    const hi = anchors[i];
    if (vdot >= lo.vdot && vdot <= hi.vdot) {
      return lo[key] + ((vdot - lo.vdot) / (hi.vdot - lo.vdot)) * (hi[key] - lo[key]);
    }
  }
  throw new RangeError(`không có điểm VDOT O2 kẹp VDOT ${vdot}`);
}

const r1 = (x) => Math.round(x * 10) / 10;

function render() {
  const anchors = lowAnchors();
  const rows = [];
  for (let vdot = PACE_VDOT_MIN; vdot <= PACE_VDOT_MAX; vdot += 1) {
    const keys = ['easySlow', 'easyFast', 'threshold', 'interval'];
    const [es, ef, t, i] = keys.map((k) =>
      vdot < FORMULA_FROM_VDOT ? fromAnchors(anchors, vdot, k) : paceAtFraction(FRACTIONS[k], vdot),
    );
    const m = secondsFor(42195, vdot) / 42.195;
    rows.push(`  [${vdot}, ${[es, ef, m, t, i].map(r1).join(', ')}],`);
  }
  return `// FILE SINH TỰ ĐỘNG bởi scripts/generate-training-pace-table.mjs. Không sửa tay.
// Nguồn và quy tắc: xem đầu script. VDOT ≥ ${FORMULA_FROM_VDOT}: công thức Daniels & Gilbert theo % VO2max
// khớp từ VDOT O2; VDOT < ${FORMULA_FROM_VDOT}: nội suy giữa các điểm VDOT O2 (vdoto2.com, 2026-12-07).

export const PACE_VDOT_MIN = ${PACE_VDOT_MIN};
export const PACE_VDOT_MAX = ${PACE_VDOT_MAX};

/** Mỗi hàng: [VDOT, E chậm, E nhanh, M, T, I] (giây/km, 0,1 s). */
export const TRAINING_PACE_TABLE: readonly (readonly [number, number, number, number, number, number])[] = [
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
    'training-pace-table.ts',
  );
  writeFileSync(out, render());
  stdout.write('Đã ghi ' + out + '\n');
}
