import { expect, test, type Page } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './helpers/a11y';
import { signInForTest } from './helpers/auth';

async function seed(page: Page, baseURL: string) {
  const { sessionId } = await signInForTest(page.context(), baseURL);
  const headers = { Cookie: `__Host-session=${sessionId}`, Origin: new URL(baseURL).origin };
  const res = await page.request.post(`${baseURL}/api/__test__/pain-proposal`, { headers });
  expect(res.status(), await res.text()).toBe(200);
}

test.describe('Hộp thư đề xuất (T28)', () => {
  test('badge trên tab, xem trước/sau, duyệt thì chuyển sang đã xử lý', async ({
    page,
    baseURL,
  }) => {
    await seed(page, baseURL ?? '');
    await page.goto('/');
    const tab = page.getByRole('link', { name: /1 đề xuất chờ duyệt/ }).first();
    await expect(tab).toBeVisible();
    await tab.click();

    await expect(page.getByRole('heading', { level: 1, name: 'Đề xuất' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Chờ duyệt · 1' })).toBeVisible();
    const card = page.getByRole('article', { name: /thành chạy nhẹ/ });
    await expect(card.getByText('Qua kiểm tra plan')).toBeVisible();
    await expect(card.getByText(/Bạn báo đau đầu gối 2 buổi liên tiếp/)).toBeVisible();
    await expect(card.getByText('Trước')).toBeVisible();
    await expect(card.getByText(/^Chạy nhẹ thay bài nặng/)).toBeVisible();
    await expectNoSeriousA11yViolations(page);

    await card.getByRole('button', { name: 'Duyệt' }).click();
    await expect(page.getByRole('heading', { name: 'Chờ duyệt · 0' })).toBeVisible();
    const done = page.getByRole('region', { name: 'Đã xử lý' });
    await expect(done.getByText('Đã duyệt')).toBeVisible();
    await expect(page.getByRole('link', { name: /1 đề xuất chờ duyệt/ })).toHaveCount(0);
  });

  test('từ chối thì plan giữ nguyên', async ({ page, baseURL }) => {
    await seed(page, baseURL ?? '');
    await page.goto('/proposals');
    await page.getByRole('button', { name: 'Từ chối' }).click();
    await expect(
      page.getByRole('region', { name: 'Đã xử lý' }).getByText('Đã từ chối'),
    ).toBeVisible();
    await expect(page.getByText('Không có đề xuất nào chờ duyệt.')).toBeVisible();
  });
});
