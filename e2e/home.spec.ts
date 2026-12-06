import { expect, test } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './helpers/a11y';

test.describe('Trang chủ', () => {
  test('hiện tên app và đạt accessibility', async ({ page }) => {
    // Ngày mẫu: thứ Năm 17/12/2026 (docs/TESTING.md).
    await page.clock.setFixedTime(new Date('2026-12-17T07:00:00+07:00'));
    await page.goto('/');
    await expect(page).toHaveTitle('Run Planner');
    await expect(page.getByRole('heading', { level: 1, name: 'Run Planner' })).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('lang', 'vi');
    await expectNoSeriousA11yViolations(page);
  });

  test('/api/health trả JSON khi mở trực tiếp trên trình duyệt', async ({ page }) => {
    const res = await page.goto('/api/health');
    expect(res?.status()).toBe(200);
    expect(res?.headers()['content-type']).toContain('application/json');
    expect(await res?.json()).toMatchObject({ ok: true });
  });
});
