import { WorkoutEditSchema } from '@run-planner/contracts';
import { describe, expect, it } from 'vitest';
import { amountText, fromDraft, moved, newStep, stepAmount, toDraft } from './workout-edit-format';

const edit = WorkoutEditSchema.parse({
  title: '6 × 800 m',
  kind: 'interval',
  date: '2026-12-22',
  steps: [
    { zone: 'E', duration_s: 900 },
    {
      repeat: 6,
      steps: [
        { zone: 'I', distance_m: 800 },
        { zone: 'E', duration_s: 90 },
      ],
    },
  ],
});

describe('form sửa bài', () => {
  it('mở rồi gửi lại thì giữ nguyên chỉ dẫn', () => {
    expect(WorkoutEditSchema.parse(fromDraft(toDraft(edit)))).toEqual(edit);
  });

  it('hiện số lượng theo đơn vị dễ đọc', () => {
    const texts = toDraft(edit).steps.flatMap((node) =>
      ('repeat' in node ? node.steps : [node]).map(amountText),
    );
    expect(texts).toEqual(['15:00', '800 m', '1:30']);
    expect(amountText({ ...newStep(), unit: 's', amount: '3690' })).toBe('61:30');
    expect(amountText({ ...newStep(), amount: '9743' })).toBe('9,743 km');
    expect(amountText({ ...newStep(), amount: '' })).toBe('chưa nhập');
  });

  it.each([
    ['m', '', null],
    ['m', '0', null],
    ['m', '1,5', null],
    ['m', '-3', null],
    ['m', '100000', 100_000],
    ['m', '100001', null],
    ['min', '1440', 86_400],
    ['min', '1441', null],
    ['s', '20', 20],
  ] as const)('đổi %s "%s" thành %s', (unit, amount, expected) => {
    expect(stepAmount({ unit, amount })).toBe(expected);
  });

  it('bước chưa nhập xong không qua được schema', () => {
    const draft = toDraft(edit);
    const steps = [{ ...newStep(), amount: '' }];
    expect(WorkoutEditSchema.safeParse(fromDraft({ ...draft, steps })).success).toBe(false);
  });

  it('đổi thứ tự chỉ trong danh sách', () => {
    expect(moved(['a', 'b', 'c'], 1, -1)).toEqual(['b', 'a', 'c']);
    expect(moved(['a', 'b'], 1, 1)).toEqual(['a', 'b']);
    expect(moved(['a', 'b'], 0, -1)).toEqual(['a', 'b']);
  });
});
