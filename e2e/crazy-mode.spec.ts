import { expect, test, type Locator, type Page } from '@playwright/test';
import { CrazyPreviewResponseSchema, CrazyTooLongSchema } from '../packages/contracts/src/index';
import { expectNoSeriousA11yViolations } from './helpers/a11y';
import { signInForTest } from './helpers/auth';
import { pickRaceDate } from './helpers/race-date';

const PREVIEW_API = '/api/plans/crazy/preview';
const SETUP_PAGE = '/plans/crazy/setup';
const RACE_DATE = '2027-01-10';

async function openSetup(page: Page) {
  await page.goto(SETUP_PAGE);
  const heading = page.getByRole('heading', { level: 1, name: 'Crazy mode' });
  await expect(heading).toBeVisible();
  // Đợi màn hoàn tất chuyển focus để WebKit không mất thao tác nhập ngày.
  await expect(heading).toBeFocused();
}

function nextPreview(page: Page) {
  return page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === PREVIEW_API && response.request().method() === 'POST',
  );
}

async function expectVisibleTouchTarget(target: Locator) {
  await expect(target).toBeInViewport({ ratio: 1 });
  const box = await target.boundingBox();
  expect(box?.width).toBeGreaterThanOrEqual(44);
  expect(box?.height).toBeGreaterThanOrEqual(44);
  // Chờ lớp nền của sheet vừa đóng mờ hẳn rồi mới kiểm nút có bị che không.
  await expect
    .poll(() =>
      target.evaluate((element) => {
        const { left, top, width, height } = element.getBoundingClientRect();
        return element.contains(document.elementFromPoint(left + width / 2, top + height / 2));
      }),
    )
    .toBe(true);
}

async function expectScreen(page: Page, action: Locator) {
  await expectVisibleTouchTarget(action);
  await expectNoSeriousA11yViolations(page);
  const viewport = page.viewportSize();
  if (!viewport) throw new Error('Thiếu viewport của profile Playwright');
  await page.setViewportSize({ width: 375, height: 812 });
  await expect.poll(() => page.evaluate(() => document.documentElement.clientWidth)).toBe(375);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  await expectVisibleTouchTarget(action);
  await page.setViewportSize(viewport);
}

test.describe('Crazy mode', () => {
  test.beforeEach(async ({ page, context, baseURL }) => {
    await page.clock.setFixedTime(new Date('2026-12-17T07:00:00+07:00'));
    await signInForTest(context, baseURL ?? '');
  });

  test('xếp test lại và xem cả bốn màn khi còn chờ kết quả test', async ({ page }) => {
    // Production: Cloudflare nén phản hồi thì ETag thành dạng yếu `W/"…"` (T71).
    await page.route(
      (url) => url.pathname === PREVIEW_API,
      async (route) => {
        const real = await route.fetch();
        const etag = real.headers()['etag'];
        expect(etag).toMatch(/^"[a-f0-9]{64}"$/);
        await route.fulfill({ response: real, headers: { ...real.headers(), etag: `W/${etag}` } });
      },
    );
    await page.goto('/plans');
    await page.getByRole('button', { name: 'Tạo plan mới', exact: true }).click();
    await page
      .getByRole('dialog', { name: 'Tạo plan mới' })
      .getByRole('button', { name: /^Crazy mode/ })
      .click();
    await expect(page.getByRole('heading', { level: 1, name: 'Crazy mode' })).toBeFocused();
    await expect(page.getByRole('radio', { name: 'HM', exact: true })).toBeChecked();
    const previewResponse = nextPreview(page);
    await pickRaceDate(page, RACE_DATE);
    const response = await previewResponse;
    expect(response.status()).toBe(200);
    const { plan: preview } = CrazyPreviewResponseSchema.parse(await response.json());
    expect(preview).toMatchObject({
      daysToRace: 24,
      benchmark: {
        status: 'test_scheduled',
        test: { date: '2026-12-19', distanceM: 5000 },
      },
      goal: null,
      advisory: 'REGENERATE_AFTER_TEST',
    });
    await expect(page.getByRole('radio', { name: 'Test lại', exact: true })).toBeChecked();
    await expect(page.getByRole('radio', { name: 'Dùng lại', exact: true })).toBeEnabled();
    const countdown = page.getByRole('region', { name: 'Tới race' });
    await expect(countdown.getByText('CN 10/01/2027', { exact: true })).toBeVisible();
    await expect(countdown.getByText('Tính trong app', { exact: true })).toBeVisible();

    const schedule = page.getByRole('button', { name: 'Xếp ngày test', exact: true });
    await expect(schedule).toBeEnabled();
    await expectScreen(page, schedule);
    await schedule.click();
    await expect(page).toHaveURL(/\/plans\/crazy\/test$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Test 5K hết sức' })).toBeVisible();
    await expect(
      page.getByRole('region', { name: 'Cách chạy' }).getByText('tối đa 90 phút', { exact: true }),
    ).toBeVisible();

    const goal = page.getByRole('button', { name: 'Xem mục tiêu', exact: true });
    await expectScreen(page, goal);
    await goal.click();
    await expect(page).toHaveURL(/\/plans\/crazy\/goal$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Mục tiêu HM' })).toBeVisible();
    await expect(page.getByText('Tạo lại plan sau khi có kết quả test.')).toBeVisible();

    const plan = page.getByRole('button', { name: 'Xem plan', exact: true });
    await expectScreen(page, plan);
    await plan.click();
    await expect(page).toHaveURL(/\/plans\/crazy\/plan$/);
    await expect(page.getByRole('heading', { level: 1, name: /Plan HM 24 ngày/i })).toBeVisible();
    await expect(page.getByRole('img', { name: /Km mỗi tuần/i })).toBeVisible();
    const scheduleRegion = page.getByRole('region', { name: 'Lịch tập' });
    await expect(scheduleRegion.getByRole('heading', { level: 3 }).first()).toBeVisible();
    await expect(
      scheduleRegion.getByRole('listitem').filter({ hasText: 'Test thành tích' }),
    ).toContainText('tối đa 90 phút');

    const save = page.getByRole('button', { name: 'Lưu bản nháp', exact: true });
    await expect(save).toBeEnabled();
    await expect(page.getByText(/app gửi bài sau khi bạn kích hoạt plan/)).toBeVisible();
    await page.getByRole('button', { name: /quy tắc/ }).click();
    const rules = page.getByRole('dialog', { name: 'Kiểm tra quy tắc' });
    await expect(rules.getByText('Dữ liệu và mốc')).toBeVisible();
    await expectNoSeriousA11yViolations(page);
    await page.keyboard.press('Escape');
    await expect(rules).toBeHidden();
    await scheduleRegion.getByRole('button', { name: /Test thành tích/ }).click();
    const workout = page.getByRole('dialog', { name: 'Test thành tích' });
    await expect(workout.getByRole('region', { name: 'Các bước' })).toBeVisible();
    await expect(workout.getByText('Thời gian tối đa')).toBeVisible();
    await expectNoSeriousA11yViolations(page);
    await page.keyboard.press('Escape');
    await expect(workout).toBeHidden();
    await expectScreen(page, save);
  });

  test('dùng lại mốc có cờ và chọn mức mục tiêu', async ({ page }) => {
    await openSetup(page);
    await pickRaceDate(page, RACE_DATE);
    const reuse = page.getByRole('radio', { name: 'Dùng lại', exact: true });
    await expect(reuse).toBeEnabled();
    const previewResponse = nextPreview(page);
    await reuse.check();
    await expect(reuse).toBeChecked();
    const response = await previewResponse;
    expect(response.status()).toBe(200);
    const { plan: preview } = CrazyPreviewResponseSchema.parse(await response.json());
    expect(preview.benchmark.status).toBe('reuse');
    expect(preview.goal).not.toBeNull();
    // Mở lịch rồi chọn lại đúng ngày cũ không được xoá lựa chọn mốc.
    await pickRaceDate(page, RACE_DATE);
    await expect(reuse).toBeChecked();
    await page.getByRole('button', { name: 'Xem mốc thành tích', exact: true }).click();
    await expect(page).toHaveURL(/\/plans\/crazy\/test$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Dùng lại mốc' })).toBeVisible();

    await page.getByRole('button', { name: 'Tính mục tiêu', exact: true }).click();
    await expect(page).toHaveURL(/\/plans\/crazy\/goal$/);
    const safe = page.getByRole('radio', { name: /^An toàn/i });
    await safe.check();
    await expect(safe).toBeChecked();
    await page.getByRole('button', { name: 'Duyệt mục tiêu, xem plan', exact: true }).click();
    await expect(page).toHaveURL(/\/plans\/crazy\/plan$/);
    await expect(page.getByRole('heading', { level: 1, name: /Plan HM 24 ngày/i })).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(/\/plans\/crazy\/goal$/);
    await expect(safe).toBeChecked();
  });

  test('gợi ý HM và mục tiêu về đích an toàn khi chưa đủ nền chạy dài cho Full', async ({
    page,
  }) => {
    await openSetup(page);
    await page.getByRole('radio', { name: 'Full', exact: true }).check();
    const previewResponse = nextPreview(page);
    await pickRaceDate(page, RACE_DATE);
    const response = await previewResponse;
    expect(response.status()).toBe(200);
    const { plan } = CrazyPreviewResponseSchema.parse(await response.json());
    expect(plan).toMatchObject({
      goal: null,
      goalUnavailableReason: 'CRAZY_MARATHON_FINISH_ONLY',
      suggestedRaceDistanceM: 21097.5,
    });
    await page.getByRole('button', { name: 'Xếp ngày test', exact: true }).click();
    await page.getByRole('button', { name: 'Xem mục tiêu', exact: true }).click();
    await expect(page).toHaveURL(/\/plans\/crazy\/goal$/);
    await expect(page.getByRole('heading', { name: 'Về đích an toàn' })).toBeVisible();
    await expect(page.getByText(/gợi ý.*HM|cân nhắc.*HM/i)).toBeVisible();
    await expectNoSeriousA11yViolations(page);
  });

  test('qua axe ở chế độ tối và vừa 375 px trên cả bốn màn', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
    await openSetup(page);
    await pickRaceDate(page, RACE_DATE);
    await page.getByRole('radio', { name: 'Dùng lại', exact: true }).check();
    for (const name of [
      'Xem mốc thành tích',
      'Tính mục tiêu',
      'Duyệt mục tiêu, xem plan',
      'Lưu bản nháp',
    ]) {
      const action = page.getByRole('button', { name, exact: true });
      await expect(action).toBeEnabled();
      await expectScreen(page, action);
      if (name !== 'Lưu bản nháp') await action.click();
    }
  });

  // Giới hạn theo spec §4.2: từ ngày tối thiểu của plan thường thì gợi ý plan thường.
  for (const { distance, last, raceDate, tooLongDate } of [
    { distance: '5K', last: 41, raceDate: '2027-01-27', tooLongDate: '2027-01-28' },
    { distance: '10K', last: 41, raceDate: '2027-01-27', tooLongDate: '2027-01-28' },
    { distance: 'HM', last: 55, raceDate: '2027-02-10', tooLongDate: '2027-02-11' },
    { distance: 'Full', last: 83, raceDate: '2027-03-10', tooLongDate: '2027-03-11' },
  ] as const) {
    test(`${distance} nhận tối đa ${last} ngày, hơn thì gợi ý plan thường`, async ({ page }) => {
      await openSetup(page);
      await page.getByRole('radio', { name: distance, exact: true }).check();
      await pickRaceDate(page, raceDate);
      await expect(
        page.getByText(`App hỗ trợ ${distance} trong khoảng 7–${last} ngày.`),
      ).toBeVisible();
      await pickRaceDate(page, tooLongDate);
      await expect(page.getByRole('alert')).toContainText(/plan thường/i);
    });
  }

  test('còn dưới 7 ngày thì chỉ xếp phần giảm tải', async ({ page }) => {
    await openSetup(page);
    await pickRaceDate(page, '2026-12-22');
    await expect(
      page.getByText('Còn dưới 7 ngày, app chỉ xếp phần giảm tải còn lại.'),
    ).toBeVisible();
    await expect(page.getByRole('radio', { name: 'Test lại', exact: true })).toHaveCount(0);
  });

  test('giữ màn nhập race khi nguồn dữ liệu lập plan chưa có', async ({ page }) => {
    await page.route(
      (url) => url.pathname === PREVIEW_API,
      (route) =>
        route.fulfill({
          status: 409,
          json: {
            error: { code: 'plan_inputs_unavailable', message: 'Chưa có dữ liệu để lập plan.' },
          },
        }),
    );
    await openSetup(page);
    await pickRaceDate(page, RACE_DATE);
    await expect(page.getByRole('alert')).toContainText(/chưa có dữ liệu/i);
    await expect(page.getByRole('button', { name: /Ngày race.*10\/1\/2027/ })).toBeVisible();
    await expect(page).toHaveURL(/\/plans\/crazy\/setup$/);
    await expectNoSeriousA11yViolations(page);
  });

  test('gợi ý plan thường khi ngày race vượt giới hạn Crazy của HM', async ({ page }) => {
    await openSetup(page);
    const previewResponse = nextPreview(page);
    await pickRaceDate(page, '2027-02-11');
    const response = await previewResponse;
    expect(response.status()).toBe(409);
    expect(CrazyTooLongSchema.parse(await response.json())).toMatchObject({
      error: { code: 'CRAZY_TOO_LONG' },
      branch: 'use_standard',
      suggestion: 'standard',
      daysToRace: 56,
    });
    await expect(page.getByRole('alert')).toContainText(/plan thường/i);
    await expect(page).toHaveURL(/\/plans\/crazy\/setup$/);
  });
});
