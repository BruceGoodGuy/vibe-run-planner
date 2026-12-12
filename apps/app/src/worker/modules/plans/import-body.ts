import {
  err,
  ok,
  PLAN_IMPORT_LIMITS,
  PLAN_IMPORT_MAX_BYTES,
  PlanImportV1Schema,
  type PlanImportIssue,
  type Result,
} from '@run-planner/contracts';
import type { ImportError, WorkoutEditError } from '@run-planner/domain';

const unsupported = 'Có trường không được hỗ trợ';
const schemaMessages = {
  week_sequence: 'Số tuần phải liên tiếp từ 1.',
  duplicate_day: 'Mỗi ngày chỉ có một bài tập.',
  too_many_nodes: 'Mỗi bài tối đa 24 nút, tính cả bước trong khối lặp.',
  too_many_workout_steps: 'Mỗi bài tối đa 60 bước sau khi bung lặp.',
  too_many_plan_steps: 'Mỗi plan tối đa 3.000 bước sau khi bung lặp.',
} as const;
export const importMessages: Record<ImportError['code'], string> = {
  IMPORT_BENCHMARK_REQUIRED: 'Hãy bổ sung mốc chạy dùng được trong trình tạo plan.',
  IMPORT_PAR_Q_POSITIVE: 'Hãy mở trình tạo plan để xem lịch chạy nhẹ phù hợp với PAR-Q.',
  MISSING_HR_REFERENCE: 'Hãy bổ sung mốc nhịp tim trong trình tạo plan.',
  NO_AVAILABLE_TRAINING_DAY: 'Hãy bổ sung ngày rảnh trong trình tạo plan.',
  NO_TRAINING_VOLUME: 'Hãy bổ sung quãng đường tập gần đây trong trình tạo plan.',
  STANDARD_PLAN_TOO_SHORT: 'Race quá gần cho lịch thường. Hãy dùng Crazy.',
  START_DATE_MISMATCH: 'Ngày bắt đầu phải là hôm nay.',
  RACE_DISTANCE_MISMATCH: 'Cự ly phải khớp race trong hồ sơ.',
  RACE_DATE_MISMATCH: 'Ngày đua phải khớp race trong hồ sơ.',
  RACE_TOO_FAR: 'Ngày đua cách ngày bắt đầu tối đa 182 ngày.',
  WEEK_COUNT_MISMATCH: 'Số tuần phải khớp lịch từ hôm nay đến trước race.',
  WORKOUT_DATE_OUTSIDE_WEEK: 'Ngày tập phải nằm trong tuần này và trước ngày đua.',
  WORKOUT_ZONE_INVALID: 'Vùng tập không hợp với loại bài.',
  WORKOUT_ZONE_MISSING: 'Thiếu vùng tập bắt buộc cho loại bài này.',
  STRIDES_LIMIT: 'Tối đa 4 lượt tăng tốc R, mỗi lượt tối đa 20 giây.',
  STEP_DISTANCE_TOO_SMALL: 'Thời lượng quá ngắn để quy đổi thành một mét.',
  IMPORT_GOAL_UNAVAILABLE: 'Chưa tính được mục tiêu từ mốc và race hiện tại.',
};

export const editMessages: Record<
  Exclude<WorkoutEditError['code'], ImportError['code'] | 'EDIT_WORKOUT_LOCKED'>,
  string
> = {
  EDIT_DATE_UNAVAILABLE: 'Chỉ dời được bài trong cùng tuần và cùng giai đoạn, từ hôm nay trở đi.',
  EDIT_DATE_TAKEN: 'Ngày này đã có bài khác.',
  EDIT_PACE_UNAVAILABLE: 'Plan chưa có pace từ mốc chạy nên chỉ đổi được tên và ngày.',
  EDIT_TOO_MANY_STEPS: 'Mỗi plan tối đa 3.000 bước sau khi bung lặp.',
};

type Issue = NonNullable<
  ReturnType<typeof PlanImportV1Schema.safeParse>['error']
>['issues'][number];
function valueAt(value: unknown, path: readonly PropertyKey[]): unknown {
  for (const key of path) {
    if (typeof value !== 'object' || value === null || !Object.hasOwn(value, key)) return;
    value = (value as Record<PropertyKey, unknown>)[key];
  }
  return value;
}

function listAt(value: unknown, key: string): readonly unknown[] {
  const list = valueAt(value, [key]);
  return Array.isArray(list) ? list : [];
}

/**
 * Chặn mảng quá dài và quá nhiều nút trước khi Zod kiểm từng phần tử: mỗi bước sai làm Zod tạo
 * lỗi cho mọi nhánh union. Plan hợp lệ luôn có số nút không quá số bước sau khi bung lặp, nên
 * trần `planSteps` dùng được cho tổng số nút.
 */
function checkArrayBounds(raw: unknown): PlanImportIssue | undefined {
  const limits = PLAN_IMPORT_LIMITS;
  const tooMany = 'Danh sách có quá nhiều mục.';
  const weeks = listAt(raw, 'weeks');
  if (weeks.length > limits.weeks) return { path: ['weeks'], message: tooMany };
  let planNodes = 0;
  for (const [i, week] of weeks.entries()) {
    const workouts = listAt(week, 'workouts');
    const path = ['weeks', i, 'workouts'];
    if (workouts.length > limits.workouts) return { path, message: tooMany };
    for (const [j, run] of workouts.entries()) {
      const steps = listAt(run, 'steps');
      let nodes = steps.length;
      for (const step of steps) {
        if (nodes > limits.nodes) break;
        nodes += listAt(step, 'steps').length;
      }
      if (nodes > limits.nodes)
        return { path: [...path, j, 'steps'], message: schemaMessages.too_many_nodes };
      planNodes += nodes;
      if (planNodes > limits.planSteps)
        return { path: ['weeks'], message: schemaMessages.too_many_plan_steps };
    }
  }
}

function explainIssue(
  issue: Issue,
  raw: unknown,
  parent: PlanImportIssue['path'] = [],
): PlanImportIssue[] {
  const path = [...parent, ...issue.path.filter((key) => typeof key !== 'symbol')];
  if (issue.code === 'invalid_union') {
    const value = valueAt(raw, path);
    if (value && typeof value === 'object') {
      const group =
        issue.errors.length === 3 &&
        (Object.hasOwn(value, 'repeat') || Object.hasOwn(value, 'steps'));
      const duration = Object.hasOwn(value, 'duration_s') && !Object.hasOwn(value, 'distance_m');
      const branch = issue.errors[group ? 2 : duration ? 1 : 0];
      if (branch?.length) return branch.flatMap((child) => explainIssue(child, raw, path));
    }
  }
  const message =
    issue.code === 'unrecognized_keys'
      ? unsupported
      : issue.code === 'custom'
        ? (schemaMessages as Record<string, string>)[issue.message]
        : issue.code === 'too_big' || issue.code === 'too_small'
          ? 'Giá trị vượt giới hạn cho phép.'
          : issue.code === 'invalid_union'
            ? 'Bước phải có vùng và đúng một trong hai trường mét hoặc giây, hoặc là một khối lặp.'
            : undefined;
  return [{ path, message: message ?? 'Giá trị thiếu hoặc không đúng định dạng.' }];
}

type BodyError =
  | { code: 'body_too_large' }
  | { code: 'invalid_json' }
  | { code: 'invalid_import'; issues: PlanImportIssue[] };

export async function readImportBody(body: ReadableStream<Uint8Array> | null) {
  const raw = await readJson(body);
  if (!raw.ok) return raw;
  const oversized = checkArrayBounds(raw.value);
  if (oversized) return err({ code: 'invalid_import' as const, issues: [oversized] });
  const parsed = PlanImportV1Schema.safeParse(raw.value);
  return parsed.success
    ? ok(parsed.data)
    : err({
        code: 'invalid_import' as const,
        issues: parsed.error.issues
          .slice(0, 20)
          .flatMap((issue) => explainIssue(issue, raw.value))
          .slice(0, 20),
      });
}

async function readJson(
  body: ReadableStream<Uint8Array> | null,
): Promise<Result<unknown, BodyError>> {
  if (!body) return err({ code: 'invalid_json' });
  const reader = body.getReader();
  const bytes = new Uint8Array(PLAN_IMPORT_MAX_BYTES);
  let size = 0;
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      if (size + chunk.value.byteLength > bytes.length) {
        void reader.cancel().catch(() => undefined);
        return err({ code: 'body_too_large' });
      }
      bytes.set(chunk.value, size);
      size += chunk.value.byteLength;
    }
    const json: unknown = JSON.parse(
      new TextDecoder('utf-8', { fatal: true, ignoreBOM: false }).decode(bytes.subarray(0, size)),
    );
    return ok(json);
  } catch {
    return err({ code: 'invalid_json' });
  } finally {
    reader.releaseLock();
  }
}
