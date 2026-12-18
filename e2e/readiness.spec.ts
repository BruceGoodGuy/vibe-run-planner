import { expect, test } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './helpers/a11y';
import { signInForTest } from './helpers/auth';

test.describe('Mức sẵn sàng (T65)', () => {
  test('HRV 7 đêm thấp: mức Thấp, tạo đề xuất rồi mở hộp thư', async ({ page, baseURL }) => {
    const base = baseURL ?? '';
    const { sessionId } = await signInForTest(page.context(), base);
    const headers = { Cookie: `__Host-session=${sessionId}`, Origin: new URL(base).origin };
    const res = await page.request.post(`${base}/api/__test__/low-hrv`, { headers });
    expect(res.status(), await res.text()).toBe(200);

    await page.goto('/');
    const card = page.getByRole('region', { name: 'Mức sẵn sàng' });
    await expect(card.getByText('Thấp', { exact: true })).toBeVisible();
    await expect(card.getByText(/HRV TB 7 đêm 40 ms, thấp hơn dải bình thường/)).toBeVisible();
    await expect(card.getByText('Quy tắc app', { exact: true })).toBeVisible();
    await expectNoSeriousA11yViolations(page);

    await card.getByRole('button', { name: /Đề xuất đổi bài nặng/ }).click();
    await expect(card.getByRole('status')).toHaveText(/Đã gửi đề xuất vào hộp thư/);
    await card.getByRole('link', { name: 'Mở hộp thư đề xuất' }).click();

    const proposal = page.getByRole('article', { name: /thành chạy nhẹ/ });
    await expect(proposal.getByText(/HRV trung bình 7 đêm 40 ms/)).toBeVisible();
    await expect(proposal.getByRole('button', { name: 'Duyệt' })).toBeVisible();
  });
});
