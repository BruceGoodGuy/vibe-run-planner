import { expect, test } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './helpers/a11y';
import { signInForTest } from './helpers/auth';

test.describe('Nhận xét AI có kiểm chứng (T23)', () => {
  test('sau check-in: AI giả viết 4 câu, chỉ câu đúng được hiện, câu bị loại có lý do', async ({
    page,
    baseURL,
  }) => {
    const base = baseURL ?? '';
    const { sessionId } = await signInForTest(page.context(), base);
    const headers = { Cookie: `__Host-session=${sessionId}`, Origin: new URL(base).origin };
    const seed = await page.request.post(`${base}/api/__test__/plan-training`, { headers });
    expect(seed.status()).toBe(200);
    const { today } = (await seed.json()) as { today: string };
    await page.clock.setFixedTime(new Date(`${today}T12:00:00+07:00`));

    await page.goto('/');
    await page.getByRole('region', { name: 'Chờ check-in' }).getByRole('link').first().click();
    await page.getByRole('button', { name: 'RPE 5 · Vừa' }).click();
    await page.getByRole('button', { name: 'Lưu', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Đã lưu check-in' })).toBeVisible();

    await page.getByRole('link', { name: 'Xem đánh giá buổi chạy' }).click();
    const card = page.getByRole('region', { name: 'Nhận xét AI' });
    await card.getByRole('button', { name: 'Viết nhận xét AI' }).click();
    await expect(card.getByText('1/4 đã đối chiếu')).toBeVisible();
    await expect(card.getByText('Bạn chạy 5 km, đúng nhịp nhẹ nhàng.')).toBeVisible();
    await expect(card.getByText('quãng đường: 5 km')).toBeVisible();
    await expect(card.getByText('3 câu đã bị loại')).toBeVisible();
    await expect(card.getByText(/dự đoán; app không hiện dự đoán của AI/)).toBeVisible();
    await expect(card.getByText(/120 km mỗi tuần.*con số không khớp/)).toBeVisible();
    await expectNoSeriousA11yViolations(page);
  });
});
