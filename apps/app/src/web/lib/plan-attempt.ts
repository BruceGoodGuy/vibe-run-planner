export const PLAN_DATA_PATH = '/plans/data';

export function withPlanAttempt(path: string, attemptId?: string) {
  return attemptId ? `${path}?attemptId=${encodeURIComponent(attemptId)}` : path;
}
