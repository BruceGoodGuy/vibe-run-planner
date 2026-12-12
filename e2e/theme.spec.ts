import { expect, test, type Page } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './helpers/a11y';
import { signInForTest } from './helpers/auth';
import { PREVIEW_URL } from './helpers/urls';

const SETTINGS = '/settings/security';
const LIGHT_CANVAS = 'rgb(242, 243, 247)';
const DARK_CANVAS = 'rgb(11, 13, 18)';

const themeOption = (page: Page, name: string) =>
  page.getByRole('group', { name: 'Giao diện' }).getByRole('radio', { name, exact: true });

async function expectMetaColors(page: Page, light: string, dark: string) {
  const metas = page.locator('meta[name="theme-color"]');
  await expect(metas).toHaveCount(2);
  for (const [scheme, color] of [
    ['light', light],
    ['dark', dark],
  ]) {
    await expect(
      page.locator(`meta[name="theme-color"][media="(prefers-color-scheme: ${scheme})"]`),
    ).toHaveAttribute('content', color!);
  }
}

test('chọn giao diện, giữ sau khi tải lại và theo màu hệ thống', async ({
  page,
  context,
  baseURL,
}) => {
  if (!baseURL) throw new Error('Thiếu baseURL của máy chủ dev');
  await page.emulateMedia({ colorScheme: 'light' });
  await signInForTest(context, baseURL);
  await page.goto(SETTINGS);
  const html = page.locator('html');
  const body = page.locator('body');
  const dark = themeOption(page, 'Tối');
  const system = themeOption(page, 'Theo hệ thống');
  await expect(system).toBeChecked();
  await expect(body).toHaveCSS('background-color', LIGHT_CANVAS);

  await dark.check();
  await expect(html).toHaveAttribute('data-theme', 'dark');
  await expect(body).toHaveCSS('background-color', DARK_CANVAS);
  await expectMetaColors(page, '#0B0D12', '#0B0D12');
  await page.reload();
  await expect(dark).toBeChecked();
  await expect(body).toHaveCSS('background-color', DARK_CANVAS);

  await system.check();
  await expect(html).not.toHaveAttribute('data-theme');
  await expectMetaColors(page, '#F2F3F7', '#0B0D12');
  await expect(body).toHaveCSS('background-color', LIGHT_CANVAS);
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(body).toHaveCSS('background-color', DARK_CANVAS);

  const otherTab = await context.newPage();
  try {
    await otherTab.goto(SETTINGS);
    await themeOption(otherTab, 'Sáng').check();
    await expect(themeOption(page, 'Sáng')).toBeChecked();
    await expect(html).toHaveAttribute('data-theme', 'light');
    await expect(body).toHaveCSS('background-color', LIGHT_CANVAS);
    await expectMetaColors(page, '#F2F3F7', '#F2F3F7');
  } finally {
    await otherTab.close();
  }

  await page.getByRole('button', { name: 'Đăng xuất', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Đăng nhập bằng passkey' })).toBeVisible();
  await expect(html).toHaveAttribute('data-theme', 'light');
  await expectMetaColors(page, '#F2F3F7', '#F2F3F7');
});

test('đăng nhập, Hôm nay, Plan và Cài đặt qua axe ở chế độ tối', async ({
  page,
  context,
  baseURL,
}) => {
  if (!baseURL) throw new Error('Thiếu baseURL của máy chủ dev');
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Đăng nhập bằng passkey' })).toBeVisible();
  await expect(page.locator('body')).toHaveCSS('background-color', DARK_CANVAS);
  await expectNoSeriousA11yViolations(page);

  await signInForTest(context, baseURL);
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'Hôm nay' })).toBeVisible();
  await expectNoSeriousA11yViolations(page);

  const nav = page.getByRole('navigation', { name: 'Điều hướng chính' });
  await nav.getByRole('link', { name: 'Plan', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Tất cả plan' })).toBeVisible();
  await expect(page.getByText('Chưa có plan đang áp dụng.')).toBeVisible();
  await expectNoSeriousA11yViolations(page);

  await nav.getByRole('link', { name: 'Cài đặt' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Cài đặt' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Tạo mã', exact: true })).toBeVisible();
  await expectNoSeriousA11yViolations(page);
});

test('bản build giữ giao diện tối khi offline và chạy dưới CSP', async ({ page, context }) => {
  const consoleCsp: string[] = [];
  page.on('console', (message) => {
    if (/content.security.policy/i.test(message.text())) consoleCsp.push(message.text());
  });
  const violations: string[] = [];
  await page.exposeFunction('reportThemeCspViolation', (violation: string) => {
    violations.push(violation);
  });
  await page.addInitScript(() => {
    const report = Reflect.get(window, 'reportThemeCspViolation') as (violation: string) => void;
    document.addEventListener('securitypolicyviolation', (event) => {
      report(event.violatedDirective + ' ' + event.blockedURI);
    });
  });

  await page.emulateMedia({ colorScheme: 'light' });
  await signInForTest(context, PREVIEW_URL);
  const response = await page.goto(PREVIEW_URL + SETTINGS);
  expect(response?.headers()['content-security-policy']).toContain("script-src 'self'");
  const body = page.locator('body');
  await expect(themeOption(page, 'Theo hệ thống')).toBeChecked();
  await expect(body).toHaveCSS('background-color', LIGHT_CANVAS);
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(body).toHaveCSS('background-color', DARK_CANVAS);
  await themeOption(page, 'Sáng').check();
  await expect(body).toHaveCSS('background-color', LIGHT_CANVAS);
  await page.emulateMedia({ colorScheme: 'light' });
  await themeOption(page, 'Tối').check();
  await expect(body).toHaveCSS('background-color', DARK_CANVAS);

  await expect
    .poll(() =>
      page.evaluate(async () => {
        const registration = await navigator.serviceWorker.getRegistration('/');
        return registration?.active?.state;
      }),
    )
    .toBe('activated');
  const precache = await page.evaluate(async () => {
    const shell = (await caches.keys()).find((key) => key.startsWith('rp-shell-'));
    if (!shell) throw new Error('Thiếu cache của app shell');
    return (await (await caches.open(shell)).keys()).map(
      (request) => new URL(request.url).pathname,
    );
  });
  expect(precache).toContain('/theme-init.js');
  expect(precache.some((path) => /^\/assets\/motion-features-[\w-]+\.js$/.test(path))).toBe(true);

  await page.goto(PREVIEW_URL);
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await context.setOffline(true);
  try {
    await page.reload();
    await expect(page.getByRole('status').filter({ hasText: 'Đang offline.' })).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(page.locator('body')).toHaveCSS('background-color', DARK_CANVAS);
    await expectMetaColors(page, '#0B0D12', '#0B0D12');
    expect(consoleCsp).toEqual([]);
    expect(violations).toEqual([]);
  } finally {
    await context.setOffline(false);
  }
});
