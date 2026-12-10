import { expect, test } from '@playwright/test';
import { PREVIEW_URL } from '../helpers/urls';

/*
 * CSP thật (bản build production) cho widget Turnstile của MRecovery (T07, SECURITY §2): script và
 * iframe từ challenges.cloudflare.com nạp được, không có vi phạm CSP nào trong trang.
 */
test.use({ baseURL: PREVIEW_URL });

declare global {
  interface Window {
    __cspViolations?: string[];
  }
}

test('MRecovery: widget Turnstile nạp được, không vi phạm CSP', async ({ page }) => {
  await page.addInitScript(() => {
    window.__cspViolations = [];
    document.addEventListener('securitypolicyviolation', (e) => {
      window.__cspViolations?.push(`${e.violatedDirective} ${e.blockedURI}`);
    });
  });
  const consoleCsp: string[] = [];
  page.on('console', (msg) => {
    if (/content security policy/i.test(msg.text())) consoleCsp.push(msg.text());
  });

  await page.goto('/recovery');
  await expect(page.getByRole('heading', { level: 1, name: 'Mã khôi phục' })).toBeVisible();
  const widget = page.getByTestId('turnstile');
  // Widget vẽ iframe trong shadow root đóng: kiểm qua danh sách frame của trang.
  await expect
    .poll(
      () => page.frames().some((f) => f.url().startsWith('https://challenges.cloudflare.com/')),
      {
        timeout: 30_000,
      },
    )
    .toBe(true);
  // Site key test luôn qua: có token nghĩa là script và iframe đều chạy được dưới CSP.
  await expect(widget.locator('input[name="cf-turnstile-response"]')).toHaveValue(/.+/, {
    timeout: 30_000,
  });

  expect(await page.evaluate(() => window.__cspViolations ?? [])).toEqual([]);
  expect(consoleCsp).toEqual([]);
});
