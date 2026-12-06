import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

/** Mọi màn hình: không có vi phạm axe mức `serious` hoặc `critical` (docs/TESTING.md). */
export async function expectNoSeriousA11yViolations(page: Page): Promise<void> {
  const { violations } = await new AxeBuilder({ page }).analyze();
  const serious = violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.map((n) => n.target.join(' ')) }));
  expect(serious).toEqual([]);
}
