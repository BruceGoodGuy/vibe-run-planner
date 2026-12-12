import { describe, expect, it } from 'vitest';
import {
  ActivatePlanRequestSchema,
  PlanIfMatchSchema,
  PlanPreviewRequestSchema,
  SavePlanRequestSchema,
} from './plans';

const id = 'fc4f3ee3-aa36-40a0-8706-2a5bd743cf17';
const revision = 'b'.repeat(64);

describe('DTO plan từ engine', () => {
  it('chỉ nhận tên và lựa chọn cho đúng nhánh', () => {
    expect(PlanPreviewRequestSchema.parse({ name: '  Chạy 10K  ', kind: 'normal' })).toEqual({
      name: 'Chạy 10K',
      kind: 'normal',
    });
    expect(PlanPreviewRequestSchema.safeParse({ name: '', kind: 'normal' }).success).toBe(false);
    expect(
      PlanPreviewRequestSchema.safeParse({ name: '10K', kind: 'normal', longRunWeekday: 5 })
        .success,
    ).toBe(false);
    expect(
      PlanPreviewRequestSchema.safeParse({
        name: '10K',
        kind: 'crazy',
        benchmarkChoice: 'retest',
        longRunWeekday: 7,
      }).success,
    ).toBe(true);
    expect(
      PlanPreviewRequestSchema.safeParse({ name: '10K', kind: 'crazy', longRunWeekday: 8 }).success,
    ).toBe(false);
  });

  it('từ chối lịch, hash đầu vào và cờ kiểm tra từ client', () => {
    const draft = { name: '10K', kind: 'normal', saveId: id, revision };
    expect(SavePlanRequestSchema.safeParse(draft).success).toBe(true);
    for (const extra of [{ inputsHash: revision }, { approvable: true }, { weeks: [] }]) {
      expect(SavePlanRequestSchema.safeParse({ ...draft, ...extra }).success).toBe(false);
    }
    expect(
      ActivatePlanRequestSchema.safeParse({ expectedActive: { id, revision }, approvable: true })
        .success,
    ).toBe(false);
    expect(ActivatePlanRequestSchema.safeParse({ expectedActive: null }).success).toBe(true);
  });

  it('chỉ nhận một ETag mạnh khi kích hoạt', () => {
    expect(PlanIfMatchSchema.parse(`"${revision}"`)).toBe(revision);
    for (const header of ['*', revision, `W/"${revision}"`, `"${revision}", "${revision}"`]) {
      expect(PlanIfMatchSchema.safeParse(header).success).toBe(false);
    }
  });
});
