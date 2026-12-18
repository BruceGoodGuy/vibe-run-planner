// Dùng project UI (jsdom) của Vitest để có localStorage.
import { afterEach, describe, expect, it } from 'vitest';
import { PLAN_ATTEMPT_TTL_MS, currentPlanAttempt, endPlanAttempt } from './plan-attempt';

afterEach(() => localStorage.clear());

describe('lượt lập plan (T71)', () => {
  it('giữ cùng một lượt qua các lần gọi, kể cả sau khi tải lại', () => {
    const first = currentPlanAttempt(1_000);
    expect(currentPlanAttempt(2_000)).toBe(first);
  });

  it('lưu plan hoặc đăng xuất thì sang lượt mới', () => {
    const first = currentPlanAttempt(1_000);
    endPlanAttempt();
    expect(currentPlanAttempt(1_000)).not.toBe(first);
  });

  it('quá 24 giờ thì sang lượt mới', () => {
    const first = currentPlanAttempt(1_000);
    expect(currentPlanAttempt(1_000 + PLAN_ATTEMPT_TTL_MS - 1)).toBe(first);
    expect(currentPlanAttempt(1_000 + PLAN_ATTEMPT_TTL_MS)).not.toBe(first);
  });

  it('dữ liệu hỏng trong localStorage thì bỏ qua', () => {
    localStorage.setItem('run-planner:plan-attempt', '{"id":"x","startedAt":"a"}');
    expect(currentPlanAttempt(1_000)).toMatch(/^[0-9a-f-]{36}$/);
  });
});
