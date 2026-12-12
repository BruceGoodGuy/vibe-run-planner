import { expect, test, type Page } from '@playwright/test';
import { PlanDetailSchema, PlanPreviewSchema } from '../packages/contracts/src/index';
import { expectNoSeriousA11yViolations } from './helpers/a11y';
import { signInForTest } from './helpers/auth';

const changeDay = (date: string, days: number) => {
  const day = new Date(`${date}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + days);
  return day.toISOString().slice(0, 10);
};

async function prepare(page: Page, baseURL: string, raceInDays: number) {
  const { sessionId } = await signInForTest(page.context(), baseURL);
  const headers = { Cookie: `__Host-session=${sessionId}`, Origin: new URL(baseURL).origin };
  const seed = await page.request.post('/api/__test__/plan-training', { headers });
  expect(seed.status()).toBe(200);
  const { today } = (await seed.json()) as { today: string };
  await page.clock.setFixedTime(new Date(`${today}T12:00:00+07:00`));
  const date = changeDay(today, raceInDays);
  const profile = await page.request.patch('/api/profile', {
    headers,
    data: {
      race: { distanceM: 10000, date, startTime: '05:30', elevationGainM: 30 },
      availability: {
        days: [2, 4, 6, 7].map((weekday) => ({ weekday, maxMinutes: 100 })),
        longRunWeekday: 7,
      },
      gym: { legWeekdays: [], upperWeekdays: [1] },
      parQ: { version: '2023', answers: Array<boolean>(7).fill(false) },
    },
  });
  expect(profile.status()).toBe(200);
  return { headers, date };
}

async function ready(page: Page) {
  await expect(page.getByRole('heading', { level: 1, name: 'Dữ liệu lập plan' })).toBeVisible();
  const injury = page.getByRole('listitem').filter({
    has: page.getByRole('heading', { name: 'Chấn thương 6 tháng', exact: true }),
  });
  await injury
    .getByText(/Bổ sung/, { exact: false })
    .filter({ hasText: /chấn thương/i })
    .last()
    .click();
  await injury.getByRole('button', { name: 'Lưu xác nhận' }).click();
  await expect(injury.getByText('Đủ', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Xác nhận mức đau' }).click();
  const pain = page.getByRole('region', { name: 'Đau hiện tại', exact: true });
  const confirm = page.waitForResponse(
    (response) =>
      response.request().method() === 'PATCH' &&
      new URL(response.url()).pathname === '/api/profile',
  );
  await pain.getByRole('button', { name: 'Lưu xác nhận' }).click();
  const response = await confirm;
  expect(response.status()).toBe(200);
  await page.getByRole('button', { name: 'Lập plan', exact: true }).click();
  return new URL(response.url()).searchParams.get('attemptId')!;
}

async function axeAndTouch(page: Page, label: string) {
  const action = page.getByRole('button', { name: label, exact: true });
  await expect(action).toBeVisible();
  const box = await action.boundingBox();
  expect(box?.width).toBeGreaterThanOrEqual(44);
  expect(box?.height).toBeGreaterThanOrEqual(44);
  await expectNoSeriousA11yViolations(page);
}

test('lập plan thường qua wizard, xem kiểm tra và thay plan thủ công', async ({
  page,
  baseURL,
}, testInfo) => {
  // Luồng dài có năm lượt axe, mỗi lượt khoảng 3 giây trên WebKit: sát trần 30 giây mặc định.
  test.slow();
  const { headers } = await prepare(page, baseURL ?? '', 66);
  await page.goto('/');
  const tab = page
    .getByRole('navigation', { name: 'Điều hướng chính' })
    .getByRole('link', { name: 'Plan', exact: true });
  await tab.click();
  await expect(tab).toHaveAttribute('aria-current', 'page');
  await expect(page.getByText('Chưa có plan đang áp dụng.')).toBeVisible();
  await axeAndTouch(page, 'Tạo plan mới');
  await page.getByRole('button', { name: 'Tạo plan mới', exact: true }).click();
  await expect(page).toHaveURL(/\/plans\/new$/);
  await page.getByLabel('Tên plan').fill('Mùa chạy 10K');
  await expect(page.getByRole('radio', { name: '10K', exact: true })).toBeChecked();
  if (testInfo.project.name === 'iphone-14-pro-max') {
    await axeAndTouch(page, 'Tiếp tục đến lịch tuần');
    await page.getByRole('button', { name: 'Tiếp tục đến lịch tuần' }).click();
  }
  await axeAndTouch(page, 'Kiểm tra dữ liệu lập plan');
  await page.getByRole('button', { name: 'Kiểm tra dữ liệu lập plan' }).click();
  const attempt = await ready(page);
  await page.getByRole('button', { name: 'Xem trước plan', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Kiểm tra mục tiêu' })).toBeVisible();
  await axeAndTouch(page, 'Lưu bản nháp');
  await page.getByRole('button', { name: 'Lưu bản nháp', exact: true }).click();
  await expect(page).toHaveURL(/\/plans\/[^/]+\/check$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Kiểm tra plan' })).toBeVisible();
  await expect(page.getByText('15/15')).toBeVisible();
  await axeAndTouch(page, 'Kích hoạt plan');
  const first = new URL(page.url()).pathname.replace(/\/check$/, '');
  await page.getByRole('button', { name: 'Kích hoạt plan', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(first + '$'));
  await expect(page.getByRole('heading', { level: 1, name: 'Mùa chạy 10K' })).toBeVisible();
  await expect(page.getByText('Chưa hỗ trợ đồng bộ đồng hồ')).toBeVisible();
  await expect(page.getByText(/Tuần này/).filter({ visible: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Ngày race' })).toBeVisible();
  await expectNoSeriousA11yViolations(page);

  const request = { kind: 'normal', name: 'Race kế tiếp' };
  const preview = await page.request.post(`/api/plans/preview?attemptId=${attempt}`, {
    headers,
    data: request,
  });
  expect(preview.status()).toBe(200);
  const { revision } = PlanPreviewSchema.parse(await preview.json());
  const saved = await page.request.post(`/api/plans?attemptId=${attempt}`, {
    headers,
    data: { ...request, revision, saveId: crypto.randomUUID() },
  });
  expect(saved.status()).toBe(201);
  const draft = PlanDetailSchema.parse(await saved.json());
  await page.goto(`/plans/${draft.id}/check`);
  await page.getByRole('button', { name: 'Kích hoạt plan', exact: true }).click();
  await expect(page.getByText(/Mùa chạy 10K.*Lưu trữ/)).toBeVisible();
  await page.getByRole('button', { name: 'Huỷ', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Kích hoạt plan', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Kích hoạt plan', exact: true }).click();
  await page.getByRole('button', { name: 'Xác nhận thay plan đang áp dụng' }).click();
  await expect(page).toHaveURL(new RegExp(`/plans/${draft.id}$`));
  await page.getByRole('link', { name: /Tất cả plan/ }).click();
  await expect(page.getByRole('link', { name: /Race kế tiếp/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /Mùa chạy 10K/ })).toBeVisible();
  await expect(page.getByText('Lưu trữ', { exact: true })).toBeVisible();
});

test('Crazy lưu lịch đã xem và đi qua cùng cổng kích hoạt', async ({ page, baseURL }) => {
  const { date } = await prepare(page, baseURL ?? '', 24);
  await page.goto('/plans');
  await page.getByRole('link', { name: /Crazy mode/ }).click();
  await page.getByRole('radio', { name: '10K', exact: true }).check();
  await page.getByLabel('Ngày race').fill(date);
  await page.getByRole('button', { name: 'Bổ sung dữ liệu lập plan', exact: true }).click();
  await ready(page);
  await page.getByRole('radio', { name: 'Dùng lại', exact: true }).check();
  await page.getByRole('button', { name: 'Xem mốc thành tích' }).click();
  await page.getByRole('button', { name: 'Tính mục tiêu' }).click();
  await page.getByRole('button', { name: /^An toàn/ }).click();
  await page.getByRole('button', { name: 'Duyệt mục tiêu, xem plan' }).click();
  await axeAndTouch(page, 'Lưu bản nháp');
  await page.getByRole('button', { name: 'Lưu bản nháp' }).click();
  await expect(page).toHaveURL(/\/plans\/[^/]+\/check$/);
  await page.getByRole('button', { name: 'Kích hoạt plan', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: /Crazy 10K/ })).toBeVisible();
  await expect(page.getByText('Đang áp dụng', { exact: true })).toBeVisible();
  await expect(
    page.getByRole('region', { name: 'Kiểm tra mục tiêu' }).getByText('Đã chọn'),
  ).toBeVisible();
});
