import { expect, test, type Page } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './helpers/a11y';
import { signInForTest } from './helpers/auth';

async function prepare(page: Page, baseURL: string) {
  const { sessionId } = await signInForTest(page.context(), baseURL);
  const headers = { Cookie: `__Host-session=${sessionId}`, Origin: new URL(baseURL).origin };
  // Có một buổi chạy 5 km cách hôm nay 2 ngày, chưa check-in.
  const seed = await page.request.post(`${baseURL}/api/__test__/plan-training`, { headers });
  expect(seed.status()).toBe(200);
  const { today } = (await seed.json()) as { today: string };
  await page.clock.setFixedTime(new Date(`${today}T12:00:00+07:00`));
}

async function expectNoHorizontalOverflow(page: Page) {
  await expect
    .poll(() =>
      page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      ),
    )
    .toBe(0);
}

test.describe('Check-in sau buổi chạy', () => {
  test('mở từ Hôm nay, chọn RPE, chỗ đau, thêm giày rồi lưu', async ({ page, baseURL }) => {
    await prepare(page, baseURL ?? '');
    await page.goto('/');
    const pending = page.getByRole('region', { name: 'Chờ check-in' });
    await expect(pending).toBeVisible();
    await pending.getByRole('link').first().click();

    await expect(page.getByRole('heading', { level: 1, name: 'Buổi chạy thế nào?' })).toBeVisible();
    await expect(page.getByText(/· 5 km/)).toBeVisible();
    const save = page.getByRole('button', { name: 'Chọn RPE để lưu' });
    await expect(save).toBeDisabled();
    await expect(page.getByRole('button', { pressed: true })).toHaveCount(0);
    await expectNoSeriousA11yViolations(page);
    await expectNoHorizontalOverflow(page);

    // Ô bấm RPE đủ lớn cho ngón tay (DESIGN.md: tối thiểu 44 px).
    const six = page.getByRole('button', { name: 'RPE 6 · Khá nặng' });
    const box = await six.boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    await six.click();
    await expect(six).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByText('6 · Khá nặng', { exact: true })).toBeVisible();

    const body = page.getByRole('group', { name: 'Cơ thể' });
    await expect(body.getByRole('checkbox', { name: 'Không đau' })).toBeChecked();
    await body.getByRole('checkbox', { name: 'Đầu gối' }).click();
    await expect(body.getByRole('checkbox', { name: 'Đầu gối' })).toBeChecked();
    await expect(body.getByRole('checkbox', { name: 'Không đau' })).not.toBeChecked();

    await page.getByRole('button', { name: 'Thêm giày' }).click();
    const sheet = page.getByRole('dialog', { name: 'Thêm giày' });
    await sheet.getByLabel('Tên giày').fill('Giày tập');
    await sheet.getByLabel('Đã chạy trước đó (km)').fill('620');
    await expectNoSeriousA11yViolations(page);
    await sheet.getByRole('button', { name: 'Lưu giày' }).click();
    await expect(sheet).toBeHidden();
    await expect(page.getByLabel('Đôi đã chạy')).toHaveValue(/.+/);
    await expect(page.getByText('Còn 80 km tới mốc thay giày (700 km).')).toBeVisible();

    await page.getByLabel('Ghi chú').fill('Gối hơi mỏi ở km cuối');
    await page.getByRole('button', { name: 'Lưu', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Đã lưu check-in' })).toBeFocused();
    // Tải buổi tập = RPE × phút: 6 × 1265 s / 60 ≈ 127.
    await expect(page.getByText('Tải buổi tập (RPE × phút): 127.')).toBeVisible();
    await expect(page.getByText('Còn 75 km tới mốc thay giày (700 km).')).toBeVisible();
    await expectNoSeriousA11yViolations(page);

    await page.getByRole('button', { name: 'Về Hôm nay' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Hôm nay' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Chờ check-in' })).toBeHidden();
  });

  test('làm được bằng bàn phím', async ({ page, baseURL }) => {
    await prepare(page, baseURL ?? '');
    await page.goto('/');
    await page.getByRole('region', { name: 'Chờ check-in' }).getByRole('link').first().focus();
    await page.keyboard.press('Enter');
    const nine = page.getByRole('button', { name: 'RPE 9 · Gần hết sức' });
    await nine.focus();
    await page.keyboard.press('Space');
    await expect(nine).toHaveAttribute('aria-pressed', 'true');
    const save = page.getByRole('button', { name: 'Lưu', exact: true });
    await save.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { level: 1, name: 'Đã lưu check-in' })).toBeFocused();
  });

  test('buổi chạy không tồn tại thì báo lỗi, không lộ dữ liệu', async ({ page, baseURL }) => {
    await prepare(page, baseURL ?? '');
    await page.goto('/activities/khong-co/checkin');
    await expect(page.getByText('Không mở được buổi chạy')).toBeVisible();
    await expectNoSeriousA11yViolations(page);
  });
});

test.describe('Hàng đợi offline (T31)', () => {
  test('check-in khi mất mạng được lưu trên máy và gửi đúng một lần khi có mạng', async ({
    page,
    context,
    baseURL,
  }) => {
    await prepare(page, baseURL ?? '');
    await page.goto('/');
    const pending = page.getByRole('region', { name: 'Chờ check-in' });
    await pending.getByRole('link').first().click();
    await expect(page.getByRole('heading', { level: 1, name: 'Buổi chạy thế nào?' })).toBeVisible();

    const posts: string[] = [];
    // Chỉ đếm lần gửi tới được máy chủ; lần thử lúc offline không có response.
    page.on('response', (response) => {
      const request = response.request();
      if (request.method() === 'POST' && /\/api\/activities\/[^/]+\/checkin$/.test(request.url()))
        posts.push(request.headers()['idempotency-key'] ?? '');
    });

    await context.setOffline(true);
    await page.getByRole('button', { name: 'RPE 5 · Vừa' }).click();
    await page.getByRole('button', { name: 'Lưu', exact: true }).click();
    // Đọc đúng dòng trạng thái cạnh nút Lưu để lỗi in ra nội dung thật.
    const saveStatus = page
      .getByRole('status')
      .filter({ hasText: /Đang lưu|mạng|thực hiện|kiểm tra|Phiên|lưu/ });
    await expect(saveStatus).toHaveText(
      'Chưa có mạng. Đã lưu check-in trên máy, sẽ tự gửi khi có mạng.',
    );
    await expectNoSeriousA11yViolations(page);
    // Về Hôm nay (điều hướng trong app, không cần mạng): thấy số check-in chờ gửi.
    await page.getByRole('link', { name: 'Hôm nay' }).first().click();
    await expect(page.getByText('1 check-in chờ gửi, app tự gửi khi có mạng.')).toBeVisible();

    const sent = page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        /\/api\/activities\/[^/]+\/checkin$/.test(response.url()) &&
        response.status() === 200,
    );
    await context.setOffline(false);
    await sent;
    await expect(page.getByText(/check-in chờ gửi/)).toHaveCount(0);

    // Mở lại app: hàng đợi đã trống, không gửi thêm.
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1, name: 'Hôm nay' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Chờ check-in' })).toHaveCount(0);
    expect(posts).toHaveLength(1);
    expect(posts[0]).toMatch(/^[0-9a-f-]{36}$/);
  });
});
