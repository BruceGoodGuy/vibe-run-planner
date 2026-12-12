import { PLAN_IMPORT_DAYS, type PlanImportIssue } from '@run-planner/contracts';
import { formatNumberVi } from '@run-planner/ui';

export const IMPORT_PROMPT = `Soạn JSON thuần theo runplanner.plan/v1. Hỏi tôi ngày bắt đầu, ngày đua, cự ly và các ngày có thể tập trước khi soạn lịch. Prompt này chỉ chứa ví dụ giả và không kèm thể lực hay dữ liệu cá nhân.

- Tài liệu chỉ có format, name, goal, start_date, weeks. goal chỉ có distance_m (5000, 10000, 21097.5 hoặc 42195) và race_date (YYYY-MM-DD), khớp race trong hồ sơ. start_date là hôm nay. Lịch kết thúc trước ngày đua, cách ngày bắt đầu tối đa 182 ngày.
- Tuần lịch từ thứ Hai đến Chủ nhật, tuần đầu và cuối có thể cụt. Liệt kê đủ các tuần giao với khoảng từ ngày bắt đầu đến trước ngày đua, tối đa 27 tuần. Mỗi tuần có week liên tiếp từ 1 và workouts (0–7 bài). Một bài mỗi ngày, chỉ xếp trong khoảng tập và đúng tuần.
- Bài chỉ có day (mon, tue, wed, thu, fri, sat, sun), kind, title và steps. name và title là văn bản một dòng, 1–100 ký tự sau khi bỏ khoảng trắng hai đầu.
- Bước chỉ có zone và đúng một trong distance_m (số nguyên 1–100000) hoặc duration_s (số nguyên 1–86400). Khối có repeat (số nguyên 2–12) và steps là các bước, không có khối lồng. Mỗi bài có ít nhất 1 bước và tối đa 24 nút (tính cả khối và bước con), 60 bước mỗi bài và 3000 bước toàn lịch sau bung lặp.
- recovery chỉ E. easy chỉ E hoặc R. R chỉ là tăng tốc ngắn, tối đa 4 lượt, mỗi lượt không quá 20 giây. long chỉ E, M hoặc HM. tempo cần cả E và T, interval cần cả E và I, race_specific cần E và M hoặc HM.
- Không thêm trường, pace, nhịp tim, tổng km hay thời gian mục tiêu. App tự tính và kiểm tải, nghỉ, ngày rảnh và giảm tải trước race.

Ví dụ cấu trúc với dữ liệu giả, minh hoạ tuần đầu:
{
  "format": "runplanner.plan/v1",
  "name": "Lịch ví dụ 10K",
  "goal": { "distance_m": 10000, "race_date": "2030-04-07" },
  "start_date": "2030-02-11",
  "weeks": [{
    "week": 1,
    "workouts": [{
      "day": "tue", "kind": "easy", "title": "Chạy nhẹ",
      "steps": [{ "zone": "E", "distance_m": 3000 }]
    }]
  }]
}`;

const weekdays = ['Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy', 'Chủ nhật'];
const labels: Record<string, string> = {
  format: 'định dạng',
  name: 'tên plan',
  goal: 'mục tiêu',
  race_date: 'ngày đua',
  start_date: 'ngày bắt đầu',
  weeks: 'các tuần',
  week: 'số tuần',
  workouts: 'danh sách bài',
  day: 'ngày tập',
  date: 'ngày tập',
  kind: 'loại bài',
  title: 'tên bài',
  steps: 'các bước',
  zone: 'vùng tập',
  distance_m: 'quãng đường',
  duration_s: 'thời lượng',
  repeat: 'số lượt',
};

function getKey(value: unknown, key: string | number): unknown {
  return value && typeof value === 'object' && Object.hasOwn(value, key)
    ? (value as Record<string | number, unknown>)[key]
    : undefined;
}

export function importIssueLocation(path: PlanImportIssue['path'], input: unknown) {
  const parts: string[] = [];
  let current = input;
  for (const [index, key] of path.entries()) {
    current = getKey(current, key);
    if (typeof key === 'string') {
      if (typeof path[index + 1] !== 'number' && Object.hasOwn(labels, key))
        parts.push(labels[key]!);
      continue;
    }
    const number = formatNumberVi(key + 1);
    switch (path[index - 1]) {
      case 'weeks':
        parts.push(`Tuần ${number}`);
        break;
      case 'workouts': {
        const day = getKey(current, 'day');
        const dayIndex = PLAN_IMPORT_DAYS.findIndex((name) => name === day);
        parts.push(weekdays[dayIndex] ?? `bài ${number}`);
        break;
      }
      case 'steps':
        parts.push(`${path[index + 1] === 'steps' ? 'khối lặp' : 'bước'} ${number}`);
        break;
    }
  }
  const location = parts.join(', ');
  return location.charAt(0).toUpperCase() + location.slice(1);
}

export function readImportText(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}
