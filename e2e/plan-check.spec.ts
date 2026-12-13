import { expect, test, type Locator, type Page } from '@playwright/test';
import { PlanCheckDraftSchema } from '../packages/contracts/src/index';
import { expectNoSeriousA11yViolations } from './helpers/a11y';
import { signInForTest } from './helpers/auth';

const DRAFT_API = '/api/plan-check/draft';
const CHECK_PAGE = '/plans/check';

async function expectTouchTarget(target: Locator) {
  await expect(target).toBeInViewport({ ratio: 1 });
  const box = await target.boundingBox();
  expect(box?.width).toBeGreaterThanOrEqual(44);
  expect(box?.height).toBeGreaterThanOrEqual(44);
  const hitInside = await target.evaluate((element) => {
    const { left, top, width, height } = element.getBoundingClientRect();
    return element.contains(document.elementFromPoint(left + width / 2, top + height / 2));
  });
  expect(hitInside).toBe(true);
}

async function expectNarrowLayout(page: Page) {
  await page.setViewportSize({ width: 375, height: 812 });
  await expect.poll(() => page.evaluate(() => document.documentElement.clientWidth)).toBe(375);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
}

test.describe('Kiểm tra plan', () => {
  test.beforeEach(async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-12-17T07:00:00+07:00'));
  });

  test('15/15 quy tắc đạt, mở wizard và chưa ghi bản nháp', async ({ page, context, baseURL }) => {
    await signInForTest(context, baseURL ?? '');
    await page.goto(CHECK_PAGE);

    const approve = page.getByRole('button', { name: 'Tạo bản nháp', exact: true });
    const back = page.getByRole('main').getByRole('link', { name: 'Plan', exact: true });
    await expect(page.getByRole('heading', { level: 1, name: 'Kiểm tra plan' })).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'Plan đạt cả 15 quy tắc an toàn' }),
    ).toBeVisible();
    await expect(page.getByText('15/15', { exact: true })).toBeVisible();
    await expect(approve).toBeEnabled();
    await expectTouchTarget(approve);
    await expectTouchTarget(back);

    const requests: string[] = [];
    page.on('request', (request) => {
      const { pathname } = new URL(request.url());
      if (pathname.startsWith('/api/')) requests.push(`${request.method()} ${pathname}`);
    });
    await expectNoSeriousA11yViolations(page);

    await expectNarrowLayout(page);
    await expectTouchTarget(back);
    await expectTouchTarget(approve);
    await approve.click();
    await expect(page).toHaveURL(/\/plans\/new$/);
    await expect(page.getByRole('heading', { name: 'Tạo plan mới', exact: true })).toBeVisible();
    expect(requests.filter((request) => request.startsWith('POST '))).toEqual([]);
  });

  test('quy tắc Chặn không đạt, nút Duyệt bị khoá kèm lý do', async ({
    page,
    context,
    baseURL,
    request,
  }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    const { sessionId } = await signInForTest(context, baseURL ?? '');
    const response = await request.get(DRAFT_API, {
      headers: { Cookie: `__Host-session=${sessionId}` },
    });
    expect(response.status()).toBe(200);
    const draft = PlanCheckDraftSchema.parse(await response.json());
    const blocked = PlanCheckDraftSchema.parse({
      ...draft,
      check: {
        ...draft.check,
        approvable: false,
        results: draft.check.results.map((rule) =>
          rule.code === 'V04'
            ? {
                ...rule,
                actual: 1.3,
                status: 'fail',
                violations: [
                  {
                    reason: 'TWO_WEEK_GROWTH',
                    weekIndex: 0,
                    date: '2026-12-17',
                    actual: 1.3,
                    threshold: rule.threshold,
                  },
                ],
              }
            : rule,
        ),
      },
    });
    await page.route(`**${DRAFT_API}`, (route) => route.fulfill({ json: blocked }));
    await page.goto(CHECK_PAGE);

    const approve = page.getByRole('button', { name: 'Tạo bản nháp', exact: true });
    const reason = /chặn.*không đạt/i;
    await expect(page.getByText('14/15', { exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Plan đạt cả 15 quy tắc an toàn' })).toHaveCount(
      0,
    );
    await expect(page.getByRole('img', { name: 'Không đạt', exact: true })).toBeVisible();
    await expect(page.getByText('Không đạt', { exact: true })).toBeVisible();
    await expect(page.getByText('Chặn', { exact: true })).toBeVisible();
    await expect(approve).toBeDisabled();
    await expect(approve).toHaveAttribute('aria-disabled', 'true');
    await expect(approve).toHaveAccessibleDescription(reason);
    await expect(page.getByText(reason)).toBeVisible();
    await expectTouchTarget(approve);
    await page.getByRole('main').getByRole('link', { name: 'Plan', exact: true }).focus();
    await page.keyboard.press('Tab');
    await expect(approve).toBeFocused();
    await approve.press('Enter');
    await expect(page).toHaveURL(/\/plans\/check$/);
    await expectNoSeriousA11yViolations(page);

    await expectNarrowLayout(page);
    await expectTouchTarget(approve);
  });
});
