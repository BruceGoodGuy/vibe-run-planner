import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CrazyPlanPreviewSchema, PlanCheckSchema } from '@run-planner/contracts';
import { ENGINE_VERSION } from '@run-planner/domain';
import { describe, expect, it } from 'vitest';
import { goldenVerdict } from './golden/compare';
import { renderGolden } from './golden/render';
import { GOLDEN_PROFILES } from './index';

// Plan thường chưa có schema đầy đủ. Kiểm các cấu trúc dùng chung qua contracts.
const sharedPlanSchema = CrazyPlanPreviewSchema.pick({
  engineVersion: true,
  goal: true,
  race: true,
  taper: true,
  weeks: true,
});

const previousCrazyDays = new Map<string, number>([
  ['c1', 7],
  ['c3', 22],
  ['c4', 42],
]);

describe('golden engine', () => {
  it('mỗi file JSON kỳ vọng ứng với một hồ sơ', () => {
    const files = readdirSync(new URL('./golden/expected/', import.meta.url))
      .filter((name) => name.endsWith('.json'))
      .sort();
    expect(files).toEqual(GOLDEN_PROFILES.map(({ id }) => `${id}.json`).sort());
  });

  it.each(GOLDEN_PROFILES)('$id', (profile) => {
    const { id, plan, check, text } = renderGolden(profile);
    expect(renderGolden(profile).text).toBe(text);
    expect(plan.engineVersion).toBe(ENGINE_VERSION);
    expect(check.engineVersion).toBe(ENGINE_VERSION);
    expect(PlanCheckSchema.parse(check)).toEqual(check);
    expect(check.approvable).toBe(true);
    expect(
      check.results.filter(({ severity, status }) => severity === 'block' && status === 'fail'),
    ).toEqual([]);
    if ('branch' in plan) {
      expect(CrazyPlanPreviewSchema.parse(plan)).toEqual(plan);
      const days = previousCrazyDays.get(id);
      if (days !== undefined) {
        expect(plan.daysToRace).toBe(days);
        expect(check.results.filter(({ status }) => status === 'fail')).toEqual([]);
      }
    } else {
      const { engineVersion, goal, race, taper, weeks } = plan;
      const shared = { engineVersion, goal, race, taper, weeks };
      expect(sharedPlanSchema.parse(shared)).toEqual(shared);
    }

    const filename = `${id}.json`;
    if (process.env.GOLDEN_OUT) {
      writeFileSync(join(process.env.GOLDEN_OUT, filename), text, { flag: 'wx' });
      return;
    }

    const storedText = readFileSync(
      new URL(`./golden/expected/${filename}`, import.meta.url),
      'utf8',
    );
    const stored = JSON.parse(storedText) as { engineVersion: number };
    const verdict = goldenVerdict({
      storedVersion: stored.engineVersion,
      engineVersion: ENGINE_VERSION,
      storedText,
      freshText: text,
    });
    expect(
      verdict,
      verdict === 'needs_version_bump'
        ? 'Engine đổi output mà chưa tăng ENGINE_VERSION hoặc fixture có phiên bản mới hơn engine'
        : 'Chạy pnpm golden:update để cập nhật fixture',
    ).toBe('match');
  });
});
