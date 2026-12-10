import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './helpers/a11y';
import { signInForTest } from './helpers/auth';
import { PREVIEW_URL } from './helpers/urls';

test.use({ baseURL: PREVIEW_URL });

const IOS_SAFARI =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 ' +
  '(KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const ANDROID_CHROME =
  'Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 ' +
  '(KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36';

async function openLogin(page: Page) {
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Đăng nhập bằng passkey' })).toBeVisible();
}

async function emulateIosSafari(page: Page, standalone = false) {
  await page.addInitScript(
    ({ userAgent, standalone }) => {
      Object.defineProperty(navigator, 'userAgent', { value: userAgent });
      Object.defineProperty(navigator, 'platform', { value: 'iPhone' });
      Object.defineProperty(navigator, 'maxTouchPoints', { value: 5 });
      Object.defineProperty(navigator, 'standalone', { value: standalone });
    },
    { userAgent: IOS_SAFARI, standalone },
  );
}

async function expectPng(request: APIRequestContext, path: string, width: number, height: number) {
  expect(new URL(path, PREVIEW_URL).origin).toBe(PREVIEW_URL);
  const response = await request.get(path);
  expect(response.status(), path).toBe(200);
  expect(response.headers()['content-type']).toContain('image/png');
  const body = await response.body();
  expect(body.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
  expect(body.subarray(12, 16).toString('ascii')).toBe('IHDR');
  expect([body.readUInt32BE(16), body.readUInt32BE(20)]).toEqual([width, height]);
}

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-17T07:00:00+07:00'));
});

test('manifest hợp lệ, icon thường và maskable có đúng kích thước', async ({ request, page }) => {
  const response = await request.get('/manifest.webmanifest');
  expect(response.status()).toBe(200);
  expect(response.headers()['content-type']).toMatch(/application\/(manifest\+)?json/);
  const manifest = (await response.json()) as {
    icons: { src: string; sizes: string; purpose?: string }[];
  };
  expect(manifest).toMatchObject({
    name: 'Run Planner',
    short_name: 'Run Planner',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    lang: 'vi',
    theme_color: '#0038FF',
    background_color: '#F6F8FB',
  });
  for (const size of [192, 512]) {
    for (const purpose of ['any', 'maskable']) {
      const icon = manifest.icons.find(
        (entry) => entry.sizes === `${size}x${size}` && (entry.purpose ?? 'any') === purpose,
      );
      expect(icon, `${size}×${size} ${purpose}`).toBeDefined();
      await expectPng(request, icon!.src, size, size);
    }
  }

  await openLogin(page);
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute(
    'href',
    '/manifest.webmanifest',
  );
  await expect(page.locator('meta[name="viewport"]')).toHaveAttribute(
    'content',
    /viewport-fit=cover/,
  );
});

test('HTML khai báo ảnh mở app iPhone 14 Pro Max và apple-touch-icon', async ({
  request,
  page,
}) => {
  await openLogin(page);
  await expect(page.locator('meta[name="apple-mobile-web-app-capable"]')).toHaveAttribute(
    'content',
    'yes',
  );
  await expect(page.locator('meta[name="apple-mobile-web-app-status-bar-style"]')).toHaveAttribute(
    'content',
    'default',
  );

  const touchIcon = await page.locator('link[rel="apple-touch-icon"]').getAttribute('href');
  expect(touchIcon).toBeTruthy();
  await expectPng(request, touchIcon!, 180, 180);

  for (const [orientation, width, height] of [
    ['portrait', 1290, 2796],
    ['landscape', 2796, 1290],
  ] as const) {
    const splash = page.locator(`link[rel="apple-touch-startup-image"][media*="${orientation}"]`);
    await expect(splash).toHaveAttribute('media', /device-width:\s*430px/);
    await expect(splash).toHaveAttribute('media', /device-height:\s*932px/);
    await expect(splash).toHaveAttribute('media', /device-pixel-ratio:\s*3/);
    const splashPath = await splash.getAttribute('href');
    expect(splashPath).toBeTruthy();
    await expectPng(request, splashPath!, width, height);
  }
});

test('Safari hướng dẫn cài một lần rồi ghi nhớ khi tải lại', async ({ page }) => {
  await emulateIosSafari(page);
  await openLogin(page);
  const guidance = page.getByText('Trong Safari, chọn Chia sẻ rồi Thêm vào màn hình chính.');
  await expect(guidance).toBeVisible();
  await expectNoSeriousA11yViolations(page);

  await page.getByRole('button', { name: 'Đã hiểu' }).click();
  await expect(guidance).toBeHidden();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Đăng nhập bằng passkey' })).toBeVisible();
  await expect(guidance).toBeHidden();
});

test('iOS ẩn hướng dẫn khi app đang chạy standalone', async ({ page }) => {
  await emulateIosSafari(page, true);
  await openLogin(page);
  await expect(page.getByRole('button', { name: 'Đã hiểu' })).toBeHidden();
});

test('nút cài gọi prompt sau khi trình duyệt báo có thể cài', async ({ page }) => {
  await page.addInitScript((userAgent) => {
    Object.defineProperty(navigator, 'userAgent', { value: userAgent });
  }, ANDROID_CHROME);
  await openLogin(page);
  const install = page.getByRole('button', { name: 'Cài ứng dụng' });
  await expect(install).toBeHidden();

  const defaultPrevented = await page.evaluate(() => {
    const event = new Event('beforeinstallprompt', { cancelable: true });
    const choice = { outcome: 'accepted', platform: 'web' };
    Object.defineProperties(event, {
      prompt: {
        value: () => {
          document.documentElement.dataset.testInstallPrompt = 'called';
          return Promise.resolve(choice);
        },
      },
      userChoice: { value: Promise.resolve(choice) },
    });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  });
  expect(defaultPrevented).toBe(true);
  await expect(install).toBeVisible();
  await expect(page.locator('html')).not.toHaveAttribute('data-test-install-prompt');
  await expectNoSeriousA11yViolations(page);

  await install.click();
  await expect(page.locator('html')).toHaveAttribute('data-test-install-prompt', 'called');
  await expect(install).toBeHidden();
});

test('đang mở màn đăng nhập thì mất mạng, banner và lỗi passkey được đọc', async ({
  page,
  context,
}) => {
  await openLogin(page);
  const offline = page.getByRole('status').filter({ hasText: 'Đang offline.' });
  await expect(offline).toBeHidden();
  await context.setOffline(true);
  await expect(offline).toBeVisible();
  await page.getByRole('button', { name: 'Đăng nhập bằng passkey' }).click();
  await expect(page.getByRole('alert')).toHaveText('Cần kết nối mạng để đăng nhập bằng passkey.');
  await expectNoSeriousA11yViolations(page);
  await context.setOffline(false);
  await expect(offline).toBeHidden();
  await expect(page.getByRole('alert')).toBeHidden();
});

test('khung Hôm nay có các tab chạm được và chừa vùng an toàn', async ({
  page,
  context,
}, testInfo) => {
  // Playwright mặc định chừa phần thanh công cụ Safari. Kiểm thêm khung standalone đủ 932 px.
  if (testInfo.project.name === 'iphone-14-pro-max') {
    await page.setViewportSize({ width: 430, height: 932 });
  }
  await signInForTest(context, PREVIEW_URL, { displayName: 'Kiểm thử PWA' });
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'Hôm nay' })).toBeVisible();
  const nav = page.getByRole('navigation', { name: 'Điều hướng chính' });
  await expect(nav.getByRole('link', { name: 'Hôm nay' })).toHaveAttribute('aria-current', 'page');
  for (const label of ['Plan', 'Chỉ số', 'Đề xuất']) {
    const tab = nav.getByRole('link', { name: new RegExp(`^${label}`) });
    await expect(tab).toHaveAttribute('aria-disabled', 'true');
    await expect(tab).toContainText('Chưa khả dụng');
  }
  await expect(nav.getByRole('link')).toHaveCount(5);
  for (const tab of await nav.getByRole('link').all()) {
    const box = await tab.boundingBox();
    expect(box?.height).toBeGreaterThanOrEqual(44);
    expect(box?.width).toBeGreaterThanOrEqual(44);
  }

  if (testInfo.project.name === 'iphone-14-pro-max') {
    const paddingBottom = await nav.evaluate((element) =>
      parseFloat(getComputedStyle(element).paddingBottom),
    );
    expect(paddingBottom).toBeGreaterThanOrEqual(22);
    await nav.evaluate((element) => element.style.setProperty('--app-safe-area-bottom', '34px'));
    await expect(nav).toHaveCSS('padding-bottom', '34px');
    const box = (await nav.boundingBox())!;
    expect(box.y + box.height).toBeCloseTo(932, 0);
  } else {
    const box = (await nav.boundingBox())!;
    const main = (await page.getByRole('main').boundingBox())!;
    expect(box.x + box.width).toBeLessThanOrEqual(main.x + 1);
  }
  await expectNoSeriousA11yViolations(page);
  await page.evaluate(() => {
    document.documentElement.dataset.testShell = 'retained';
  });
  await nav.getByRole('link', { name: 'Cài đặt' }).click();
  await expect(page).toHaveURL('/settings/security');
  await expect(page.getByRole('heading', { level: 1, name: 'Cài đặt' })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-test-shell', 'retained');
});
