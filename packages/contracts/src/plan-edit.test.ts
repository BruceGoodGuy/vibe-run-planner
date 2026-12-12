import { describe, expect, it } from 'vitest';
import { EditedPlanSnapshotSchema, WorkoutEditSchema } from './plan-edit';

const step = { zone: 'E', distance_m: 1000 };
const form = { title: 'Chạy nhẹ', kind: 'easy', date: '2026-12-22', steps: [step] };
const snapshot = (edits: unknown[]) => ({
  format: 'runplanner.plan-edit-snapshot/v1',
  base: { today: '2026-12-01' },
  edits,
});

describe('WorkoutEditSchema', () => {
  it('nhận chỉ dẫn hợp lệ và bỏ khoảng trắng quanh tên', () => {
    expect(WorkoutEditSchema.parse({ ...form, title: '  Chạy nhẹ ' })).toEqual(form);
  });

  it.each([
    ['tự đặt pace', { ...form, pace: 240 }],
    ['tự đặt thứ tự bài', { ...form, seq: 1 }],
    ['tự đặt pace trong bước', { ...form, steps: [{ ...step, pace: 240 }] }],
    ['loại bài test', { ...form, kind: 'benchmark_test' }],
    ['ngày sai', { ...form, date: '2026-02-30' }],
    ['không có bước', { ...form, steps: [] }],
    ['tên nhiều dòng', { ...form, title: 'a\nb' }],
    ['khối lồng nhau', { ...form, steps: [{ repeat: 2, steps: [{ repeat: 2, steps: [step] }] }] }],
  ])('từ chối %s', (_, value) => {
    expect(WorkoutEditSchema.safeParse(value).success).toBe(false);
  });

  it('giữ trần 24 mục và 60 bước sau khi bung lặp', () => {
    const issue = (steps: unknown[]) =>
      WorkoutEditSchema.safeParse({ ...form, steps }).error?.issues[0]?.message;
    const block = { repeat: 12, steps: [step] };
    expect(issue(Array(5).fill(block) as unknown[])).toBeUndefined();
    expect(issue([...(Array(5).fill(block) as unknown[]), step])).toBe('too_many_workout_steps');
    expect(issue(Array(13).fill({ ...block, repeat: 2 }) as unknown[])).toBe('too_many_nodes');
  });
});

describe('EditedPlanSnapshotSchema', () => {
  it('mỗi bài chỉ có một chỉ dẫn, xếp theo thứ tự', () => {
    const at = (seq: number) => ({ ...form, seq });
    expect(EditedPlanSnapshotSchema.safeParse(snapshot([at(1), at(3)])).success).toBe(true);
    expect(EditedPlanSnapshotSchema.safeParse(snapshot([at(3), at(1)])).success).toBe(false);
    expect(EditedPlanSnapshotSchema.safeParse(snapshot([at(1), at(1)])).success).toBe(false);
    expect(EditedPlanSnapshotSchema.safeParse(snapshot([])).success).toBe(false);
  });
});
