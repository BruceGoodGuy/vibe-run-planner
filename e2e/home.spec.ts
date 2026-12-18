import { expect, test, type Page } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './helpers/a11y';
import { signInForTest } from './helpers/auth';

async function expectNoHorizontalOverflow(page: Page) {
  await expect
    .poll(() =>
      page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      ),
    )
    .toBe(0);
}

test.describe('Trang chủ', () => {
  test('hiện tên app và đạt accessibility', async ({ page }) => {
    // Ngày mẫu: thứ Năm 17/12/2026 (docs/TESTING.md).
    await page.clock.setFixedTime(new Date('2026-12-17T07:00:00+07:00'));
    await page.goto('/');
    await expect(page).toHaveTitle('Run Planner');
    const heading = (page.viewportSize()?.width ?? 0) < 900 ? 'Run Planner' : 'Đăng nhập';
    await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
    await expect(
      page.getByText('Run Planner', { exact: true }).filter({ visible: true }),
    ).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('lang', 'vi');
    await expectNoSeriousA11yViolations(page);
  });

  test('/api/health trả JSON khi mở trực tiếp trên trình duyệt', async ({ page }) => {
    const res = await page.goto('/api/health');
    expect(res?.status()).toBe(200);
    expect(res?.headers()['content-type']).toContain('application/json');
    expect(await res?.json()).toMatchObject({ ok: true });
  });

  test('có thanh bên web ở các màn toàn trang, điện thoại giữ màn riêng', async ({
    page,
    context,
    baseURL,
  }) => {
    await signInForTest(context, baseURL ?? '', { displayName: 'Người dùng thanh bên' });
    const desktop = (page.viewportSize()?.width ?? 0) >= 900;
    const nav = page.getByRole('navigation', { name: 'Điều hướng chính' });
    for (const [path, heading] of [
      ['/plans/data', 'Dữ liệu lập plan'],
      ['/plans/check', 'Kiểm tra plan'],
      ['/plans/crazy/setup', 'Crazy mode'],
      ['/onboarding', 'Thiết lập Run Planner'],
    ] as const) {
      await test.step(heading, async () => {
        await page.goto(path);
        await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
        if (desktop) {
          await expect(nav).toBeVisible();
          await expect(nav.getByRole('link', { name: 'Plan', exact: true })).toHaveAttribute(
            'href',
            '/plans',
          );
          await expect(page.getByText('Người dùng thanh bên', { exact: true })).toBeVisible();
          await expect(page.getByText('Đăng nhập bằng passkey', { exact: true })).toBeVisible();
        } else {
          await expect(nav).toBeHidden();
        }
      });
    }
  });

  test('giảm chuyển động: chuyển màn và lùi lịch sử, đưa focus về tiêu đề', async ({
    page,
    context,
    baseURL,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.addInitScript(() => {
      Object.defineProperty(document, 'startViewTransition', {
        value: () => {
          document.documentElement.dataset.transitionCalled = 'true';
          throw new Error('Đang bật giảm chuyển động');
        },
      });
    });
    await signInForTest(context, baseURL ?? '');
    await page.goto('/');
    const nav = page.getByRole('navigation', { name: 'Điều hướng chính' });
    await nav.getByRole('link', { name: 'Plan', exact: true }).click();
    await expect(page).toHaveURL('/plans');
    await expect(page.getByRole('heading', { level: 1, name: 'Plan', exact: true })).toBeFocused();
    await expect(nav.getByRole('link', { name: 'Plan', exact: true })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
    await page.goBack();
    await expect(page).toHaveURL('/');
    await expect(page.getByRole('heading', { level: 1, name: 'Hôm nay' })).toBeFocused();
    await expect(page).toHaveTitle('Run Planner');
    await expect(page.locator('html')).not.toHaveAttribute('data-transition-called');
  });

  test('mở Hồ sơ và race dùng lại lượt lập plan đang mở như ở Hôm nay (T71)', async ({
    page,
    context,
    baseURL,
  }) => {
    await signInForTest(context, baseURL ?? '');
    await page.goto('/');
    const dataHeading = page.getByRole('heading', { level: 1, name: 'Dữ liệu lập plan' });
    const nextDataRequest = () =>
      page.waitForRequest(
        (request) => new URL(request.url()).pathname === '/api/profile/plan-data',
      );

    const fromToday = nextDataRequest();
    await page.getByRole('link', { name: 'Dữ liệu lập plan', exact: true }).click();
    await expect(dataHeading).toBeVisible();
    const firstAttempt = new URL((await fromToday).url()).searchParams.get('attemptId');
    expect(firstAttempt).toBeTruthy();

    await page.goBack();
    await page.getByRole('link', { name: 'Cài đặt bảo mật' }).click();
    const fromSettings = nextDataRequest();
    await page.getByRole('link', { name: 'Hồ sơ và race Dữ liệu lập plan', exact: true }).click();
    await expect(dataHeading).toBeVisible();
    // T71: lượt chỉ kết thúc khi lưu plan, đăng xuất hoặc quá 24 giờ.
    const sameAttempt = new URL((await fromSettings).url()).searchParams.get('attemptId');
    expect(sameAttempt).toBe(firstAttempt);
  });

  test('màn tài khoản và khung điều hướng vừa chiều rộng 375 px', async ({
    page,
    context,
    baseURL,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/');
    const passkey = page.getByRole('button', { name: 'Đăng nhập bằng passkey' });
    await expect(passkey).toBeInViewport();
    expect((await passkey.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    await expectNoHorizontalOverflow(page);

    await page.getByRole('link', { name: 'Dùng mã khôi phục' }).click();
    await expect(page.getByLabel('Mã gồm 44 ký tự')).toBeVisible();
    const submit = page.getByRole('button', { name: 'Đăng nhập', exact: true });
    await expect(submit).toBeInViewport();
    expect((await submit.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    await expectNoHorizontalOverflow(page);

    await signInForTest(context, baseURL ?? '');
    await page.goto('/');
    const nav = page.getByRole('navigation', { name: 'Điều hướng chính' });
    await expect(nav).toBeInViewport({ ratio: 1 });
    await expectNoHorizontalOverflow(page);
    await nav.getByRole('link', { name: 'Plan', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Plan', exact: true })).toBeVisible();
    await expectNoHorizontalOverflow(page);

    await nav.getByRole('link', { name: 'Cài đặt' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Cài đặt' })).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await page.getByRole('button', { name: /^Giao diện/ }).click();
    await expect(page.getByRole('dialog', { name: 'Giao diện' })).toBeVisible();
    await expectNoHorizontalOverflow(page);
  });
});
