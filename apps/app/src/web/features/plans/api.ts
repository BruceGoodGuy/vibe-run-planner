import {
  ApiErrorSchema,
  PlanDetailSchema,
  PlanErrorDetailsSchema,
  PlanPreviewSchema,
  PlansListSchema,
  WeekEditorSchema,
  WorkoutEditorSchema,
  WorkoutPushOverviewSchema,
  type ActivePlanRef,
  type PlanDetail,
  type PlanErrorDetails,
  type PlanPreviewRequest,
  type SavePlanRequest,
} from '@run-planner/contracts';
import { endPlanAttempt, withPlanAttempt } from '../../lib/plan-attempt';

type Schema<T> = { safeParse(value: unknown): { success: true; data: T } | { success: false } };
const root = '/api/plans';
const failed = {
  code: 'network',
  message: 'Chưa nhận được phản hồi từ máy chủ. Hãy thử lại.',
};

type PlanRequestError = typeof failed & PlanErrorDetails;
async function request<T>(
  url: string,
  schema: Schema<T>,
  init?: RequestInit,
): Promise<{ data: T; error?: never } | { data?: never; error: PlanRequestError }> {
  try {
    const response = await fetch(url, { ...init, credentials: 'same-origin', cache: 'no-store' });
    const raw: unknown = await response.json();
    if (response.ok) {
      const parsed = schema.safeParse(raw);
      if (parsed.success) return { data: parsed.data };
    } else {
      const parsed = ApiErrorSchema.safeParse(raw);
      const details = PlanErrorDetailsSchema.safeParse(raw);
      if (parsed.success) return { error: { ...parsed.data.error, ...details.data } };
    }
  } catch {
    // Có thể mất phản hồi sau khi D1 đã ghi. Lưu lại bằng cùng mã yêu cầu.
  }
  return { error: failed };
}

/** Plan đã lưu thì lượt lập plan kết thúc: lượt sau hỏi lại đau và chấn thương (T71). */
function endAttemptOnSuccess<R extends { data?: unknown }>(result: R): R {
  if (result.data !== undefined) endPlanAttempt();
  return result;
}

function post(body: unknown, headers?: Record<string, string>): RequestInit {
  return {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  };
}

type WorkoutRequest = {
  planId: string;
  workoutId: string;
  revision: string;
  /** JSON đã kiểm bằng `WorkoutEditSchema`. */
  body: string;
  attemptId?: string;
};
const workoutUrl = (planId: string, workoutId: string) =>
  `${root}/${encodeURIComponent(planId)}/workouts/${encodeURIComponent(workoutId)}`;
const workoutInit = (method: string, { revision, body }: WorkoutRequest): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json', 'If-Match': `"${revision}"` },
  body,
});

type WeekRequest = {
  planId: string;
  weekStart: string;
  revision: string;
  /** JSON đã kiểm bằng `WeekRescheduleSchema`. */
  body: string;
  attemptId?: string;
};
const weekUrl = (planId: string, weekStart: string) =>
  `${root}/${encodeURIComponent(planId)}/weeks/${encodeURIComponent(weekStart)}`;
const weekInit = (method: string, { revision, body }: WeekRequest): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json', 'If-Match': `"${revision}"` },
  body,
});

export const plansApi = {
  list(cursor?: string, signal?: AbortSignal) {
    const query = cursor ? '?' + new URLSearchParams({ cursor }).toString() : '';
    return request(root + query, PlansListSchema, { signal });
  },
  get(id: string, signal?: AbortSignal) {
    return request(`${root}/${encodeURIComponent(id)}`, PlanDetailSchema, { signal });
  },
  preview(input: PlanPreviewRequest, attemptId: string) {
    return request(withPlanAttempt(root + '/preview', attemptId), PlanPreviewSchema, post(input));
  },
  previewImport(text: string, attemptId: string) {
    return request(withPlanAttempt(root + '/import/preview', attemptId), PlanPreviewSchema, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: text,
    });
  },
  saveImport(text: string, revision: string, key: string, attemptId: string) {
    return request(withPlanAttempt(root + '/import', attemptId), PlanDetailSchema, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'If-Match': `"${revision}"`,
        'Idempotency-Key': key,
      },
      body: text,
    }).then(endAttemptOnSuccess);
  },
  /** Xoá plan bản nháp hoặc lưu trữ (T73). Lỗi thì ném để hộp xác nhận báo lại. */
  async remove(id: string) {
    const response = await fetch(`${root}/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      credentials: 'same-origin',
    });
    if (response.status !== 204) throw new Error('delete_plan_failed');
  },
  /** Huỷ plan đang áp dụng (T73): chuyển vào Lưu trữ, app gỡ bài từ hôm nay khỏi intervals.icu. */
  async cancel(id: string) {
    const response = await fetch(`${root}/${encodeURIComponent(id)}/cancel`, {
      method: 'POST',
      credentials: 'same-origin',
    });
    if (response.status !== 204) throw new Error('cancel_plan_failed');
  },
  save(input: SavePlanRequest, attemptId: string) {
    return request(withPlanAttempt(root, attemptId), PlanDetailSchema, post(input)).then(
      endAttemptOnSuccess,
    );
  },
  workout(planId: string, workoutId: string, signal?: AbortSignal) {
    return request(workoutUrl(planId, workoutId), WorkoutEditorSchema, { signal });
  },
  previewWorkout(input: WorkoutRequest, signal?: AbortSignal) {
    const url = workoutUrl(input.planId, input.workoutId) + '/preview';
    return request(withPlanAttempt(url, input.attemptId), PlanDetailSchema, {
      ...workoutInit('POST', input),
      signal,
    });
  },
  saveWorkout(input: WorkoutRequest) {
    const url = workoutUrl(input.planId, input.workoutId);
    return request(
      withPlanAttempt(url, input.attemptId),
      PlanDetailSchema,
      workoutInit('PATCH', input),
    );
  },
  /** Dữ liệu màn đổi lịch tuần (T19). */
  week(planId: string, weekStart: string, signal?: AbortSignal) {
    return request(weekUrl(planId, weekStart), WeekEditorSchema, { signal });
  },
  previewWeek(input: WeekRequest, signal?: AbortSignal) {
    const url = weekUrl(input.planId, input.weekStart) + '/preview';
    return request(withPlanAttempt(url, input.attemptId), PlanDetailSchema, {
      ...weekInit('POST', input),
      signal,
    });
  },
  saveWeek(input: WeekRequest) {
    const url = weekUrl(input.planId, input.weekStart);
    return request(
      withPlanAttempt(url, input.attemptId),
      PlanDetailSchema,
      weekInit('PATCH', input),
    );
  },
  /** Trạng thái gửi bài của plan đang áp dụng tới intervals.icu. */
  pushOverview(signal?: AbortSignal) {
    return request('/api/sync/workouts', WorkoutPushOverviewSchema, { signal });
  },
  /** Mở khoá các bài lỗi và gửi ngay. */
  retryPush() {
    return request('/api/sync/workouts/retry', WorkoutPushOverviewSchema, { method: 'POST' });
  },
  activate(draft: PlanDetail) {
    const expectedActive: ActivePlanRef | null = draft.active && {
      id: draft.active.id,
      revision: draft.active.revision,
    };
    return request(
      `${root}/${encodeURIComponent(draft.id)}/activate`,
      PlanDetailSchema,
      post({ expectedActive }, { 'If-Match': `"${draft.revision}"` }),
    );
  },
};
