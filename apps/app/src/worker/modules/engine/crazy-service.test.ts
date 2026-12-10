import {
  LocalDateSchema,
  PlanPreparationInputSchema,
  type LocalDate,
} from '@run-planner/contracts';
import { describe, expect, it, vi } from 'vitest';
import { testCrazyPreviewSources } from '../test-support';
import { previewCrazyPlan } from './crazy-service';

const race = { date: LocalDateSchema.parse('2027-01-10'), distanceM: 21097.5 };
const userId = 'penn-test';

describe('previewCrazyPlan', () => {
  it('dùng nguồn theo người dùng, ưu tiên test lại khi mốc nóng', async () => {
    const sources = {
      ...testCrazyPreviewSources,
      loadInputs: vi.fn((id: string) => testCrazyPreviewSources.loadInputs(id)),
      loadReadiness: vi.fn((id: string, date: LocalDate) =>
        testCrazyPreviewSources.loadReadiness(id, date),
      ),
    };
    const result = await previewCrazyPlan(userId, { race }, sources);
    expect(sources.loadInputs).toHaveBeenCalledExactlyOnceWith(userId);
    expect(sources.loadReadiness).toHaveBeenCalledExactlyOnceWith(userId, '2026-12-17');
    expect(result).toMatchObject({
      ok: true,
      value: {
        plan: {
          daysToRace: 24,
          benchmark: {
            status: 'test_scheduled',
            flags: [expect.objectContaining({ code: 'HOT' })],
            test: { date: '2026-12-19', distanceM: 5000 },
          },
          goal: null,
          advisory: 'REGENERATE_AFTER_TEST',
        },
        setup: { benchmark: { usable: true }, benchmarkChoice: 'retest' },
      },
    });
  });

  it('tôn trọng lựa chọn dùng lại và cập nhật ngày chạy dài hợp lệ', async () => {
    const result = await previewCrazyPlan(
      userId,
      { race, benchmarkChoice: 'reuse', longRunWeekday: 6 },
      testCrazyPreviewSources,
    );
    expect(result).toMatchObject({
      ok: true,
      value: {
        plan: { benchmark: { status: 'reuse' } },
        setup: { benchmarkChoice: 'reuse', longRunWeekday: 6 },
      },
    });
    if (!result.ok) throw new Error('Thiếu preview dùng lại mốc');
    expect(result.value.plan.goal).not.toBeNull();
  });

  it('trả preview với benchmark null khi hồ sơ chưa có mốc', async () => {
    const inputs = PlanPreparationInputSchema.parse(
      await testCrazyPreviewSources.loadInputs(userId),
    );
    const result = await previewCrazyPlan(
      userId,
      { race },
      {
        ...testCrazyPreviewSources,
        loadInputs: () => Promise.resolve({ ...inputs, benchmark: null }),
      },
    );
    expect(result).toMatchObject({
      ok: true,
      value: {
        plan: { benchmark: { status: 'test_scheduled' } },
        setup: { benchmark: null, benchmarkChoice: 'retest' },
      },
    });
  });

  it('trả đúng nhánh chỉ taper với mốc dùng lại được khi race dưới 7 ngày', async () => {
    const result = await previewCrazyPlan(
      userId,
      { race: { ...race, date: LocalDateSchema.parse('2026-12-23') }, benchmarkChoice: 'retest' },
      testCrazyPreviewSources,
    );
    expect(result).toMatchObject({
      ok: true,
      value: {
        plan: {
          branch: 'taper_only',
          benchmark: { status: 'reuse' },
        },
      },
    });
    if (!result.ok) throw new Error('Thiếu preview chỉ taper');
    const progress = result.value.plan.goal?.steps.find(({ code }) => code === 'PROGRESS');
    expect(progress).toMatchObject({
      deltaS: 0,
      inputs: { suppressionReason: 'PROGRESS_SUPPRESSED_TAPER_ONLY' },
    });
  });

  it('giữ plan marathon và gợi ý HM khi chưa đủ chạy dài', async () => {
    const result = await previewCrazyPlan(
      userId,
      { race: { ...race, distanceM: 42195 } },
      testCrazyPreviewSources,
    );
    expect(result).toMatchObject({
      ok: true,
      value: {
        plan: {
          goal: null,
          goalUnavailableReason: 'CRAZY_MARATHON_FINISH_ONLY',
          suggestedRaceDistanceM: 21097.5,
        },
        setup: { limits: { marathonMinLongRunKm: 24, standardMinDays: 84 } },
      },
    });
  });

  it('xếp test theo mặc định khi mốc có cờ và hồ sơ chưa có tham chiếu nhịp tim', async () => {
    const inputs = PlanPreparationInputSchema.parse(
      await testCrazyPreviewSources.loadInputs(userId),
    );
    const result = await previewCrazyPlan(
      userId,
      { race },
      {
        ...testCrazyPreviewSources,
        loadInputs: () => Promise.resolve({ ...inputs, heartRate: {} }),
      },
    );
    expect(result).toMatchObject({
      ok: true,
      value: {
        plan: { benchmark: { status: 'test_scheduled' } },
        setup: { benchmarkChoice: 'retest' },
      },
    });
  });

  it('xử lý dữ liệu không sẵn sàng, ngày đã qua và lịch chạy dài sai', async () => {
    const invalidInputs = { ...testCrazyPreviewSources, loadInputs: () => Promise.resolve(null) };
    const invalidReadiness = {
      ...testCrazyPreviewSources,
      loadReadiness: () => Promise.resolve({}),
    };
    const choices = { race };
    await expect(previewCrazyPlan(userId, choices, null)).resolves.toEqual({
      ok: false,
      error: 'plan_inputs_unavailable',
    });
    await expect(previewCrazyPlan(userId, choices, invalidInputs)).resolves.toEqual({
      ok: false,
      error: 'plan_inputs_unavailable',
    });
    await expect(previewCrazyPlan(userId, choices, invalidReadiness)).resolves.toEqual({
      ok: false,
      error: 'plan_inputs_unavailable',
    });
    await expect(
      previewCrazyPlan(
        userId,
        { race: { ...race, date: LocalDateSchema.parse('2026-12-16') } },
        testCrazyPreviewSources,
      ),
    ).resolves.toEqual({ ok: false, error: 'race_not_in_future' });
    await expect(
      previewCrazyPlan(userId, { race: { ...race, distanceM: 1600 } }, testCrazyPreviewSources),
    ).resolves.toEqual({ ok: false, error: 'unsupported_distance' });
    await expect(
      previewCrazyPlan(userId, { race, longRunWeekday: 1 }, testCrazyPreviewSources),
    ).resolves.toEqual({ ok: false, error: 'long_run_day_unavailable' });
  });
});
