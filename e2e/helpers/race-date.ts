import type { Page } from '@playwright/test';

/** Chọn ngày race (`YYYY-MM-DD`) bằng lịch chung, ở cả sheet điện thoại và popover web. */
export async function pickRaceDate(page: Page, date: string) {
  const [year, month, day] = date.split('-').map(Number);
  await page.getByRole('button', { name: /^Ngày race/ }).click();
  const target = page
    .getByRole('grid')
    .getByRole('button', { name: new RegExp(`\\b${day}\\b.*\\b0?${month}\\b.*\\b${year}\\b`) });
  await page.getByRole('grid').waitFor();
  for (let step = 0; step < 12 && (await target.count()) === 0; step += 1) {
    await page.locator('.rp-calendar-nav').getByRole('button').last().click();
  }
  await target.click();
  if ((page.viewportSize()?.width ?? 0) < 900) {
    await page.getByRole('button', { name: `Chọn ${day}/${month}/${year}`, exact: true }).click();
  }
}
