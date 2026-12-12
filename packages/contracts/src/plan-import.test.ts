import { describe, expect, it } from 'vitest';
import { PLAN_IMPORT_DAYS, PlanImportV1Schema, planImportJsonSchema } from './plan-import';

const step = { zone: 'E', distance_m: 5000 };
const run = { day: 'tue', kind: 'easy', title: '  Chạy nhẹ  ', steps: [step] };
const week = { week: 1, workouts: [run] };
const doc = {
  format: 'runplanner.plan/v1',
  name: ' Lịch tập ',
  goal: { distance_m: 21097.5, race_date: '2027-04-20' },
  start_date: '2027-01-01',
  weeks: [week],
};

describe('PlanImportV1Schema', () => {
  it('nhận cự ly HM và chuẩn hoá văn bản', () => {
    const parsed = PlanImportV1Schema.parse(doc);
    expect(parsed.name).toBe('Lịch tập');
    expect(parsed.weeks[0]?.workouts[0]?.title).toBe('Chạy nhẹ');
  });

  it('xuất JSON Schema từ cùng contract', () => {
    const schema = planImportJsonSchema();
    expect(schema).toMatchObject({
      title: doc.format,
      additionalProperties: false,
      properties: { format: { const: doc.format }, weeks: { maxItems: 27 } },
    });
  });

  it.each([
    { ...doc, format: 'v2' },
    { ...doc, pace: 300 },
    { ...doc, goal: { ...doc.goal, target_time: 3600 } },
    { ...doc, name: 'Lịch\u000a' },
    { ...doc, name: '\u202eLịch' },
    { ...doc, name: 'Lịch\u2028' },
    { ...doc, name: 'Lịch\ud800' },
    { ...doc, weeks: [{ ...week, total_km: 5 }] },
    { ...doc, weeks: [{ ...week, week: 2 }] },
    { ...doc, weeks: [{ ...week, workouts: [run, run] }] },
  ])('từ chối tài liệu ngoài contract %#', (value) => {
    expect(PlanImportV1Schema.safeParse(value).success).toBe(false);
  });

  it.each([
    { ...run, hr: 180 },
    { ...run, title: 'Bài\u007f' },
    { ...run, steps: [{ ...step, pace: 1 }] },
    { ...run, steps: [{ ...step, duration_s: 60 }] },
    { ...run, steps: [{ ...step, distance_m: -1 }] },
    { ...run, steps: [{ zone: 'E', duration_s: 0 }] },
    { ...run, steps: [{ ...step, distance_m: 1.5 }] },
    { ...run, steps: [{ repeat: 2, steps: [step], hr: 1 }] },
    { ...run, steps: [{ repeat: 2, steps: [{ repeat: 2, steps: [step] }] }] },
    { ...run, steps: [{ repeat: 2, steps: Array(22).fill(step) }, step, step] },
    { ...run, steps: [{ repeat: 12, steps: Array(6).fill(step) }] },
  ])('từ chối bài hoặc bước ngoài contract %#', (workout) => {
    expect(
      PlanImportV1Schema.safeParse({ ...doc, weeks: [{ ...week, workouts: [workout] }] }).success,
    ).toBe(false);
  });

  it('giới hạn tổng số bước sau bung lặp', () => {
    const longRun = { ...run, steps: [{ repeat: 12, steps: Array(5).fill(step) }] };
    const days = [...PLAN_IMPORT_DAYS];
    const weeks = Array.from({ length: 8 }, (_, i) => ({
      week: i + 1,
      workouts: (i === 7 ? days.slice(0, 1) : days).map((day) => ({ ...longRun, day })),
    }));
    expect(PlanImportV1Schema.safeParse({ ...doc, weeks }).success).toBe(true);
    weeks[7]!.workouts.push({ ...longRun, day: 'tue' });
    expect(PlanImportV1Schema.safeParse({ ...doc, weeks }).success).toBe(false);
  });
});
