import { expect, test, type Page } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './helpers/a11y';
import { signInForTest } from './helpers/auth';

async function seedTest5k(page: Page, baseURL: string) {
  const { sessionId } = await signInForTest(page.context(), baseURL);
  const headers = { Cookie: `__Host-session=${sessionId}`, Origin: new URL(baseURL).origin };
  const seed = await page.request.post(`${baseURL}/api/__test__/test-5k`, { headers });
  expect(seed.status()).toBe(200);
  return ((await seed.json()) as { activityId: string }).activityId;
}

test.describe('Màn Đánh giá sau buổi chạy (T24)', () => {
  test('Test 5K: hero, từng km, chỉ số có công thức, bối cảnh, nhận xét AI', async ({
    page,
    baseURL,
  }) => {
    const id = await seedTest5k(page, baseURL ?? '');
    await page.goto(`/activities/${id}`);
    await expect(page.getByRole('heading', { level: 1, name: 'Test 5K hết sức' })).toBeVisible();
    await expect(page.getByText(/· 30°C/)).toBeVisible();

    const hero = page.getByRole('region', { name: 'Đánh giá buổi chạy' });
    await expect(hero.getByText('21:18')).toBeVisible();
    await expect(hero.getByText('4:16')).toBeVisible();
    await expect(hero.getByText('173 / 183')).toBeVisible();

    const km = page.getByRole('region', { name: 'Từng km' });
    await expect(km.getByRole('row')).toHaveCount(6);
    await expect(km.getByRole('row', { name: /KM 5 4:11 181/ })).toBeVisible();

    const metrics = page.getByRole('region', { name: 'Chỉ số buổi này' });
    await expect(metrics.getByText('Nóng', { exact: true })).toBeVisible();
    const formula = metrics.getByText('Công thức: nhiệt độ');
    await formula.focus();
    await page.keyboard.press('Enter');
    await expect(metrics.getByText(/T > 28°C: HOT/)).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(metrics.getByText(/T > 28°C: HOT/)).toBeHidden();

    const context = page.getByRole('region', { name: 'Bối cảnh của bạn' });
    await expect(context.getByText('6h06')).toBeVisible();
    await expect(context.getByText('50 ms')).toBeVisible();

    await expect(page.getByRole('link', { name: 'Xem đề xuất đổi pace' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Ảnh hưởng tới plan' })).toBeVisible();
    await page
      .getByRole('region', { name: 'Nhận xét AI' })
      .getByRole('button', { name: 'Viết nhận xét AI' })
      .click();
    await expect(page.getByText('1/4 đã đối chiếu')).toBeVisible();

    await expectNoSeriousA11yViolations(page);
    await expect
      .poll(() =>
        page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        ),
      )
      .toBe(0);
  });

  test('buổi không tồn tại: báo lỗi, không lộ dữ liệu', async ({ page, baseURL }) => {
    await seedTest5k(page, baseURL ?? '');
    await page.goto('/activities/khong-co');
    await expect(page.getByText('Không mở được buổi chạy')).toBeVisible();
    await expectNoSeriousA11yViolations(page);
  });
});

test.describe('Lịch sử chạy và chi tiết bằng hình (T67)', () => {
  test('mở lịch sử từ Chỉ số, xem đường chạy, biểu đồ theo km rồi xoá đường chạy', async ({
    page,
    baseURL,
  }) => {
    const id = await seedTest5k(page, baseURL ?? '');
    await page.goto('/insights');
    await page.getByRole('link', { name: 'Lịch sử chạy' }).click();
    await expect(page).toHaveURL(/\/activities$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Lịch sử chạy' })).toBeVisible();
    const row = page.getByRole('link', { name: /Test 5K hết sức/ });
    await expect(row).toContainText('5 km');
    await expect(row).toContainText('4:16/km');
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      ),
    ).toBeLessThanOrEqual(0);
    await expectNoSeriousA11yViolations(page);

    await row.click();
    await expect(page).toHaveURL(new RegExp(`/activities/${id}$`));
    const route = page.getByRole('region', { name: 'Đường chạy' });
    await expect(route.getByRole('img', { name: /đã bỏ 200 m đầu và cuối/ })).toBeVisible();
    const trends = page.getByRole('region', { name: 'Theo từng km' });
    await expect(
      trends.getByRole('img', { name: /Nhịp tim trung bình từng km\. KM 1: 165/ }),
    ).toBeVisible();
    await expect(trends.getByRole('img', { name: /Guồng chân trung bình từng km/ })).toBeVisible();
    await expectNoSeriousA11yViolations(page);

    await route.getByRole('button', { name: 'Xoá đường chạy' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Xoá đường chạy' }).click();
    await expect(page.getByText('Đã xoá đường chạy của buổi này.')).toBeVisible();
    await page.reload();
    await expect(page.getByRole('heading', { level: 1, name: 'Test 5K hết sức' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Đường chạy' })).toHaveCount(0);
  });
});
