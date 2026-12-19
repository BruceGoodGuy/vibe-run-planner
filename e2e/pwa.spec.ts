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

test('Safari: hướng dẫn chỉ hiện một lần, kể cả khi chưa bấm Đã hiểu', async ({ page }) => {
  await emulateIosSafari(page);
  await openLogin(page);
  const guidance = page.getByText('Trong Safari, chọn Chia sẻ rồi Thêm vào màn hình chính.');
  await expect(guidance).toBeVisible();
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
  await expect(nav.getByRole('link', { name: 'Plan', exact: true })).toHaveAttribute(
    'href',
    '/plans',
  );
  await expect(nav.getByRole('link', { name: 'Chỉ số', exact: true })).toHaveAttribute(
    'href',
    '/insights',
  );
  await expect(nav.getByRole('link', { name: 'Đề xuất', exact: true })).toHaveAttribute(
    'href',
    '/proposals',
  );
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

/** Chờ service worker kích hoạt xong (chỉ bản build đăng ký `/sw.js`). */
async function waitForActiveWorker(page: Page) {
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const registration = await navigator.serviceWorker.getRegistration('/');
        return registration?.active?.state ?? 'chưa có';
      }),
    )
    .toBe('activated');
}

/** Tải lại để trang được service worker điều khiển (sw.ts không `clients.claim()`). */
async function reloadUnderWorker(page: Page) {
  await page.reload();
  await expect
    .poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null))
    .toBe(true);
}

/** Đường dẫn của mọi mục trong Cache Storage, theo tên cache. */
function cachedPaths(page: Page) {
  return page.evaluate(async () => {
    const out: Record<string, string[]> = {};
    for (const name of await caches.keys()) {
      const requests = await (await caches.open(name)).keys();
      out[name] = requests.map((request) => new URL(request.url).pathname);
    }
    return out;
  });
}

test('service worker đăng ký, kích hoạt và precache có index.html', async ({ page }) => {
  await openLogin(page);
  await waitForActiveWorker(page);
  const caches = await cachedPaths(page);
  const shells = Object.keys(caches).filter((name) => name.startsWith('rp-shell-'));
  expect(shells).toHaveLength(1);
  const precached = caches[shells[0]!]!;
  expect(precached).toContain('/'); // index.html lưu dưới khoá `/`
  expect(precached).toContain('/manifest.webmanifest');
  // Lần cài đầu (chưa có controller) không phải bản mới: không hiện banner cập nhật.
  await expect(page.getByRole('region', { name: 'Bản mới' })).toBeHidden();
  expect(precached.some((path) => /^\/assets\/index-[\w-]+\.js$/.test(path))).toBe(true);
  expect(precached.some((path) => /^\/assets\/index-[\w-]+\.css$/.test(path))).toBe(true);
});

test('offline rồi tải lại: khung Hôm nay hiện từ cache, có banner offline', async ({
  page,
  context,
  browserName,
}) => {
  // Dữ liệu bài hôm nay (network-first cho /api/today) kiểm bằng fixture trong
  // apps/app/src/web/pwa/sw-core.test.ts; màn Hôm nay thật và route thuộc T25/T31.
  await signInForTest(context, PREVIEW_URL, { displayName: 'Kiểm thử offline' });
  await page.goto('/');
  const heading = page.getByRole('heading', { level: 1, name: 'Hôm nay' });
  await expect(heading).toBeVisible();
  await waitForActiveWorker(page);

  await context.setOffline(true);
  await page.reload();
  await expect(heading).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Điều hướng chính' })).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'Đang offline.' })).toBeVisible();
  await expect(page.getByText('Chưa kết nối được máy chủ.', { exact: false })).toBeVisible();
  await expectNoSeriousA11yViolations(page);

  // Có mạng lại: app tự hỏi lại máy chủ, rời khung offline mà không cần người dùng tải lại.
  await context.setOffline(false);
  await expect(page.getByText('Chưa kết nối được máy chủ.', { exact: false })).toBeHidden();
  await expect(page.getByRole('status').filter({ hasText: 'Đang offline.' })).toBeHidden();
  // WebKit: signInForTest gắn cookie bằng context.route, mà Playwright WebKit không chặn được
  // request đi qua service worker, nên sau khi có mạng lại WebKit thấy 401 và về màn đăng nhập.
  if (browserName === 'webkit') {
    await expect(page.getByRole('button', { name: 'Đăng nhập bằng passkey' })).toBeVisible();
  } else {
    await expect(page.getByText('Xin chào, Kiểm thử offline.')).toBeVisible();
  }
});

test('máy báo có mạng nhưng không tới được máy chủ: khung offline có nút Thử lại', async ({
  page,
}) => {
  // Trang chưa do service worker điều khiển nên page.route chặn được trên cả hai trình duyệt.
  await page.route('**/api/account/me', (route) => route.abort('connectionrefused'));
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'Hôm nay' })).toBeVisible();
  await expect(page.getByText('Chưa kết nối được máy chủ.', { exact: false })).toBeVisible();
  // Máy vẫn báo có mạng: không hiện banner "Đang offline." sai sự thật.
  await expect(page.getByRole('status').filter({ hasText: 'Đang offline.' })).toBeHidden();
  await expectNoSeriousA11yViolations(page);

  await page.unroute('**/api/account/me');
  await page.getByRole('button', { name: 'Thử lại' }).click();
  await expect(page.getByRole('button', { name: 'Đăng nhập bằng passkey' })).toBeVisible();
});

test.skip('tạo check-in khi offline, có mạng lại thì gửi đúng một lần', () => {
  // docs/PWA.md test 4. Hàng đợi offline thuộc T31; bật lại và viết ca này ở T31.
});

test('không có request /api/* nào trong Cache Storage', async ({ page, context }) => {
  await signInForTest(context, PREVIEW_URL, { displayName: 'Kiểm thử cache' });
  await page.goto('/');
  await waitForActiveWorker(page);
  // Trang do service worker điều khiển: mọi request dưới đây đi qua sự kiện fetch của nó.
  await reloadUnderWorker(page);
  // Chromium có phiên thật (200); WebKit trả 401 vì signInForTest không gắn được cookie cho
  // request qua service worker. Quyết định cache của sw-core chỉ theo đường dẫn nên cả hai đều kiểm.
  const statuses = await page.evaluate(async () => {
    const paths = [
      '/api/account/me',
      '/api/account/passkeys',
      '/api/account/sessions',
      '/api/auth/me',
      '/api/health',
      '/api/today',
      '/api/plans/active',
    ];
    return Promise.all(
      paths.map(async (path) => (await fetch(path, { credentials: 'same-origin' })).status),
    );
  });
  expect(statuses.every((status) => status > 0)).toBe(true);
  await page.goto('/settings/security');
  await expect(page.locator('main')).toBeVisible();

  const paths = Object.values(await cachedPaths(page)).flat();
  expect(paths.length).toBeGreaterThan(0);
  expect(paths.filter((path) => path === '/api' || path.startsWith('/api/'))).toEqual([]);
});

test('có service worker mới: hiện banner cập nhật, không tự tải lại', async ({ page }) => {
  await openLogin(page);
  await waitForActiveWorker(page);
  await reloadUnderWorker(page);
  await page.evaluate(() => {
    document.documentElement.dataset.testPage = 'giu-nguyen';
  });

  // Giả lập bản deploy mới: đăng ký URL khác trong cùng scope, trình duyệt cài một worker mới
  // và để nó chờ (sw.ts không skipWaiting khi cài).
  await page.evaluate(() => navigator.serviceWorker.register('/sw.js?ban=2', { scope: '/' }));
  const banner = page.getByRole('region', { name: 'Bản mới' });
  await expect(banner).toContainText('Có bản mới, cập nhật?');
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const registration = await navigator.serviceWorker.getRegistration('/');
        return registration?.waiting?.state ?? 'không chờ';
      }),
    )
    .toBe('installed');
  await expect(page.locator('html')).toHaveAttribute('data-test-page', 'giu-nguyen');
  expect(await page.evaluate(() => navigator.serviceWorker.controller?.scriptURL)).not.toContain(
    'ban=2',
  );
  await expectNoSeriousA11yViolations(page);

  await banner.getByRole('button', { name: 'Cập nhật' }).click();
  await expect(page.locator('html')).not.toHaveAttribute('data-test-page');
  await expect
    .poll(() => page.evaluate(() => navigator.serviceWorker.controller?.scriptURL ?? ''))
    .toContain('ban=2');
});

test('banner cập nhật: Để sau thì ẩn, trang vẫn giữ nguyên', async ({ page }) => {
  await openLogin(page);
  await waitForActiveWorker(page);
  await reloadUnderWorker(page);
  await page.evaluate(() => {
    document.documentElement.dataset.testPage = 'giu-nguyen';
  });
  await page.evaluate(() => navigator.serviceWorker.register('/sw.js?ban=2', { scope: '/' }));
  const banner = page.getByRole('region', { name: 'Bản mới' });
  await banner.getByRole('button', { name: 'Để sau' }).click();
  await expect(banner).toBeHidden();
  await expect(page.locator('html')).toHaveAttribute('data-test-page', 'giu-nguyen');
});

test('đăng xuất xoá dữ liệu đã lưu cho offline', async ({ page, context }) => {
  await signInForTest(context, PREVIEW_URL, { displayName: 'Kiểm thử đăng xuất' });
  await page.goto('/settings/security');
  await expect(page.getByRole('heading', { level: 1, name: 'Cài đặt' })).toBeVisible();
  await page.evaluate(async () => {
    const cache = await caches.open('rp-data-v1');
    await cache.put('/api/today', new Response('{"bai":"Easy"}'));
  });
  await page.getByRole('button', { name: 'Đăng xuất', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Đăng nhập bằng passkey' })).toBeVisible();
  await expect.poll(() => page.evaluate(() => caches.has('rp-data-v1'))).toBe(false);
});

test('mất mạng: bấm Đăng xuất thì báo cần mạng, không giả vờ đã đăng xuất', async ({
  page,
  context,
}) => {
  await signInForTest(context, PREVIEW_URL, { displayName: 'Kiểm thử đăng xuất offline' });
  await page.goto('/settings/security');
  await expect(page.getByRole('heading', { level: 1, name: 'Cài đặt' })).toBeVisible();
  // Cắt mạng riêng request đăng xuất: route của signInForTest trên WebKit vẫn gửi được khi
  // context.setOffline, nên giả lỗi mạng ở đúng request này.
  await page.route('**/api/auth/logout', (route) => route.abort('internetdisconnected'));
  await page.getByRole('button', { name: 'Đăng xuất', exact: true }).click();
  await expect(
    page.getByRole('alert').filter({ hasText: 'Cần kết nối mạng để đăng xuất.' }),
  ).toBeVisible();
  await expect(page.getByRole('heading', { level: 1, name: 'Cài đặt' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Đăng xuất', exact: true })).toBeEnabled();
});

test('phiên bị thu hồi: lần mở sau xoá dữ liệu đã lưu cho offline', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Đăng nhập bằng passkey' })).toBeVisible();
  await page.evaluate(async () => {
    const cache = await caches.open('rp-data-v1');
    await cache.put('/api/today', new Response('{"bai":"Easy"}'));
  });
  // Chưa có phiên (hoặc phiên đã bị thu hồi): /api/account/me trả 401.
  await page.reload();
  await expect(page.getByRole('button', { name: 'Đăng nhập bằng passkey' })).toBeVisible();
  await expect.poll(() => page.evaluate(() => caches.has('rp-data-v1'))).toBe(false);
});

test.describe('màn tải lười (T32)', () => {
  test.use({ serviceWorkers: 'block' });

  test('nạp chunk lỗi thì hiện màn lỗi có nút tải lại, các tab khác vẫn dùng được', async ({
    page,
    context,
  }) => {
    await signInForTest(context, PREVIEW_URL, { displayName: 'Kiểm thử chunk' });
    await page.route(/\/assets\/InsightsScreen-[^/]+\.js$/, (route) => route.abort('failed'));
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1, name: 'Hôm nay' })).toBeVisible();
    const nav = page.getByRole('navigation', { name: 'Điều hướng chính' });
    await nav.getByRole('link', { name: 'Chỉ số', exact: true }).click();
    const alert = page.getByRole('alert').filter({ hasText: 'Không tải được màn này' });
    await expect(alert).toBeVisible();
    await expect(alert.getByRole('button', { name: 'Tải lại' })).toBeVisible();
    await expect(nav).toBeVisible();
    await expectNoSeriousA11yViolations(page);

    await nav.getByRole('link', { name: 'Plan', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Plan', exact: true })).toBeVisible();
    await expect(alert).toHaveCount(0);
  });
});
