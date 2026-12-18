import { expect, test } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './helpers/a11y';
import { signInForTest } from './helpers/auth';

const today = '2026-12-17';
const item = (status: string, error: string | null = null) => ({
  workoutId: crypto.randomUUID(),
  date: today,
  status,
  error,
  at: status === 'sent' ? '2026-12-17T01:00:00.000Z' : null,
});

test('mục Kết nối hiện trạng thái, gửi lại bài lỗi và không hiện key (T29)', async ({
  page,
  context,
  baseURL,
}) => {
  await page.clock.setFixedTime(new Date(`${today}T05:00:00.000Z`));
  await signInForTest(context, baseURL ?? '');
  let retried = false;
  await page.route('**/api/sync/workouts', (route) =>
    route.fulfill({
      json: { connected: true, today, items: [item('sent'), item('error', 'unauthorized')] },
    }),
  );
  await page.route('**/api/sync/workouts/retry', (route) => {
    retried = route.request().method() === 'POST';
    return route.fulfill({
      json: { connected: true, today, items: [item('sent'), item('pending')] },
    });
  });
  await page.route('**/api/sync/status', (route) =>
    route.fulfill({
      json: {
        source: 'intervals_icu',
        lastSyncedAt: '2026-12-17T00:05:00.000Z',
        lastError: null,
      },
    }),
  );

  await page.goto('/settings/security');
  const section = page.getByRole('region', { name: 'Kết nối' });
  await section.scrollIntoViewIfNeeded();
  await expect(section.getByText('1 bài chưa gửi được')).toBeVisible();
  await expect(section.getByText('intervals.icu từ chối API key.')).toBeVisible();
  await expect(section.getByText(/Lần cuối 07:05/)).toBeVisible();
  await expect(section.getByText('Chưa dùng')).toBeVisible();
  await expectNoSeriousA11yViolations(page);

  const retry = section.getByRole('button', { name: 'Gửi lại bài lỗi' });
  expect((await retry.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  await retry.click();
  await expect(section.getByText('Đã kết nối')).toBeVisible();
  await expect(section.getByText(/1 bài đã gửi · 1 bài chờ gửi/)).toBeVisible();
  await expect(retry).toBeHidden();
  expect(retried).toBe(true);
  expect(await page.content()).not.toMatch(/api[_-]?key\s*[:=]/i);
});

test('mục Kết nối khi máy chủ chưa có key intervals.icu', async ({ page, context, baseURL }) => {
  await signInForTest(context, baseURL ?? '');
  await page.route('**/api/sync/workouts', (route) =>
    route.fulfill({ json: { connected: false, today, items: [] } }),
  );
  await page.goto('/settings/security');
  const section = page.getByRole('region', { name: 'Kết nối' });
  await expect(section.getByText('Chưa kết nối')).toBeVisible();
  await expect(section.getByText(/Máy chủ chưa có API key/)).toBeVisible();
  await expect(section.getByRole('button', { name: 'Gửi lại bài lỗi' })).toHaveCount(0);
});

test('mục Kết nối hiện lỗi đồng bộ gần nhất và đồng bộ lại thật qua máy chủ (T62)', async ({
  page,
  context,
  baseURL,
}) => {
  await signInForTest(context, baseURL ?? '');
  await page.route('**/api/sync/workouts', (route) =>
    route.fulfill({ json: { connected: true, today, items: [] } }),
  );
  // Lần đầu: lỗi gần nhất là key bị từ chối. Bấm "Đồng bộ lại" gọi máy chủ thật (nguồn giả, thành công).
  await page.route('**/api/sync/status', (route) =>
    route.fulfill({
      json: {
        source: 'intervals_icu',
        lastSyncedAt: null,
        lastError: { code: 'unauthorized', failedAt: '2026-12-17T01:00:00.000Z' },
      },
    }),
  );
  await page.goto('/settings/security');
  const section = page.getByRole('region', { name: 'Kết nối' });
  await section.scrollIntoViewIfNeeded();
  await expect(section.getByText('Lỗi đồng bộ')).toBeVisible();
  await expect(section.getByText(/intervals\.icu từ chối API key\. Lúc 08:00/)).toBeVisible();
  await expectNoSeriousA11yViolations(page);

  const pull = section.getByRole('button', { name: 'Đồng bộ lại' });
  expect((await pull.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  const response = page.waitForResponse(
    (r) => r.url().endsWith('/api/sync/pull') && r.request().method() === 'POST',
  );
  await pull.click();
  expect((await response).status()).toBe(200);
  await expect(section.getByText('Đã đồng bộ')).toBeVisible();
  await expect(section.getByText('Lỗi đồng bộ')).toHaveCount(0);
});
