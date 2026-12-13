import { expect, test, type Page } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './helpers/a11y';
import { signInForTest } from './helpers/auth';
import { PREVIEW_URL } from './helpers/urls';

const SETTINGS = '/settings/security';
const LIGHT_CANVAS = 'rgb(242, 243, 247)';
const DARK_CANVAS = 'rgb(11, 13, 18)';

const themeGroup = (page: Page) => page.getByRole('group', { name: 'Giao diện' });

const themeOption = (page: Page, name: string) =>
  themeGroup(page).getByRole('radio', { name, exact: true });

const themeSheet = (page: Page) => page.getByRole('dialog', { name: 'Giao diện', exact: true });

async function openTheme(page: Page) {
  if ((page.viewportSize()?.width ?? 0) >= 900) return;
  await page.getByRole('button', { name: /^Giao diện/ }).click();
  await expect(themeSheet(page)).toBeVisible();
  await expect(themeSheet(page)).not.toHaveAttribute('data-starting-style');
}

async function chooseTheme(page: Page, name: string) {
  await themeGroup(page).getByText(name, { exact: true }).click();
  await expect(themeOption(page, name)).toBeChecked();
  await closeTheme(page);
}

async function closeTheme(page: Page) {
  if ((page.viewportSize()?.width ?? 0) >= 900) return;
  await themeSheet(page).getByRole('button', { name: 'Huỷ' }).click();
  await expect(themeSheet(page)).toBeHidden();
}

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
  await openTheme(page);
  await expect(system).toBeChecked();
  await expect(body).toHaveCSS('background-color', LIGHT_CANVAS);

  await chooseTheme(page, 'Tối');
  await expect(html).toHaveAttribute('data-theme', 'dark');
  await expect(body).toHaveCSS('background-color', DARK_CANVAS);
  await expectMetaColors(page, '#0B0D12', '#0B0D12');
  await page.reload();
  await openTheme(page);
  await expect(dark).toBeChecked();
  await expect(body).toHaveCSS('background-color', DARK_CANVAS);

  await chooseTheme(page, 'Theo hệ thống');
  await expect(html).not.toHaveAttribute('data-theme');
  await expectMetaColors(page, '#F2F3F7', '#0B0D12');
  await expect(body).toHaveCSS('background-color', LIGHT_CANVAS);
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(body).toHaveCSS('background-color', DARK_CANVAS);

  const otherTab = await context.newPage();
  try {
    await otherTab.goto(SETTINGS);
    await openTheme(otherTab);
    await chooseTheme(otherTab, 'Sáng');
    await openTheme(page);
    await expect(themeOption(page, 'Sáng')).toBeChecked();
    await expect(html).toHaveAttribute('data-theme', 'light');
    await expect(body).toHaveCSS('background-color', LIGHT_CANVAS);
    await expectMetaColors(page, '#F2F3F7', '#F2F3F7');
    await closeTheme(page);
  } finally {
    await otherTab.close();
  }

  await page.getByRole('button', { name: 'Đăng xuất', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Đăng nhập bằng passkey' })).toBeVisible();
  await expect(html).toHaveAttribute('data-theme', 'light');
  await expectMetaColors(page, '#F2F3F7', '#F2F3F7');
});

test('đăng nhập và mã khôi phục qua axe ở chế độ tối', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Đăng nhập bằng passkey' })).toBeVisible();
  await expect(page.locator('body')).toHaveCSS('background-color', DARK_CANVAS);
  await expectNoSeriousA11yViolations(page);

  await page.getByRole('link', { name: 'Dùng mã khôi phục' }).click();
  await expect(page.getByLabel('Mã gồm 44 ký tự')).toBeVisible();
  await expect(page.getByTestId('turnstile')).toBeVisible();
  await expectNoSeriousA11yViolations(page);
});

test('Hôm nay, Plan và Cài đặt qua axe ở chế độ tối', async ({ page, context, baseURL }) => {
  if (!baseURL) throw new Error('Thiếu baseURL của máy chủ dev');
  await page.emulateMedia({ colorScheme: 'dark' });
  await signInForTest(context, baseURL);
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'Hôm nay' })).toBeVisible();
  await expectNoSeriousA11yViolations(page);

  const nav = page.getByRole('navigation', { name: 'Điều hướng chính' });
  await nav.getByRole('link', { name: 'Plan', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Plan', exact: true })).toBeVisible();
  await expect(page.getByText('Chưa có plan đang áp dụng.')).toBeVisible();
  await expectNoSeriousA11yViolations(page);

  await nav.getByRole('link', { name: 'Cài đặt' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Cài đặt' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Tạo mã', exact: true })).toBeVisible();
  await expectNoSeriousA11yViolations(page);
});

test('các hộp thoại Cài đặt qua axe ở chế độ tối', async ({ page, context, baseURL, request }) => {
  if (!baseURL) throw new Error('Thiếu baseURL của máy chủ dev');
  await page.emulateMedia({ colorScheme: 'dark' });
  const { userId } = await signInForTest(context, baseURL);
  const other = await request.post('/api/__test__/session', {
    headers: { Origin: new URL(baseURL).origin },
    data: { userId },
  });
  expect(other.status()).toBe(200);
  await page.goto(SETTINGS);

  if ((page.viewportSize()?.width ?? 0) < 900) {
    await openTheme(page);
    await expectNoSeriousA11yViolations(page);
    await closeTheme(page);
  }

  await page.getByRole('button', { name: '+ Thêm passkey cho thiết bị khác' }).click();
  const passkey = page.getByRole('dialog', { name: 'Thêm passkey' });
  await expect(passkey).toBeVisible();
  await expectNoSeriousA11yViolations(page);
  await page.keyboard.press('Escape');
  await expect(passkey).toBeHidden();

  await page.getByRole('button', { name: 'Đăng xuất mọi thiết bị khác' }).click();
  const confirm = page.getByRole('alertdialog', { name: 'Đăng xuất mọi thiết bị khác?' });
  await expect(confirm).toBeVisible();
  await expectNoSeriousA11yViolations(page);
  await confirm.getByRole('button', { name: 'Huỷ' }).click();
  await expect(confirm).toBeHidden();
});

test('bản build mở sheet và hộp xác nhận dưới CSP, giữ giao diện tối khi offline', async ({
  page,
  context,
  request,
}) => {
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
  const { userId } = await signInForTest(context, PREVIEW_URL);
  const other = await request.post(PREVIEW_URL + '/api/__test__/session', {
    headers: { Origin: PREVIEW_URL },
    data: { userId },
  });
  expect(other.status()).toBe(200);
  const response = await page.goto(PREVIEW_URL + SETTINGS);
  expect(response?.headers()['content-security-policy']).toContain("script-src 'self'");
  expect(response?.headers()['content-security-policy']).toMatch(/style-src 'self';/);
  const body = page.locator('body');
  await openTheme(page);
  await expect(page.locator('style')).toHaveCount(0);
  await expect(themeOption(page, 'Theo hệ thống')).toBeChecked();
  await expect(body).toHaveCSS('background-color', LIGHT_CANVAS);
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(body).toHaveCSS('background-color', DARK_CANVAS);
  await chooseTheme(page, 'Sáng');
  await expect(body).toHaveCSS('background-color', LIGHT_CANVAS);
  await page.emulateMedia({ colorScheme: 'light' });
  await openTheme(page);
  await chooseTheme(page, 'Tối');
  await expect(body).toHaveCSS('background-color', DARK_CANVAS);

  await page.getByRole('button', { name: '+ Thêm passkey cho thiết bị khác' }).click();
  const passkey = page.getByRole('dialog', { name: 'Thêm passkey' });
  await expect(passkey).toBeVisible();
  await expect(page.locator('style')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(passkey).toBeHidden();
  await page.getByRole('button', { name: 'Đăng xuất mọi thiết bị khác' }).click();
  const confirm = page.getByRole('alertdialog', { name: 'Đăng xuất mọi thiết bị khác?' });
  await expect(confirm).toBeVisible();
  await expect(page.locator('style')).toHaveCount(0);
  await confirm.getByRole('button', { name: 'Huỷ' }).click();
  await expect(confirm).toBeHidden();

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
