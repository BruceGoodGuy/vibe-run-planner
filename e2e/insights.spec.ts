import { expect, test } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './helpers/a11y';
import { signInForTest } from './helpers/auth';

test.describe('Chỉ số (T27)', () => {
  test('người mới: mở từ thanh tab, hiện trạng thái thiếu dữ liệu', async ({
    page,
    context,
    baseURL,
  }) => {
    await signInForTest(context, baseURL ?? '', { displayName: 'Người dùng chỉ số' });
    await page.goto('/');
    await page.getByRole('link', { name: 'Chỉ số', exact: true }).filter({ visible: true }).click();
    await expect(page).toHaveURL(/\/insights$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Chỉ số' })).toBeVisible();
    await expect(page.getByText('Chưa đủ dữ liệu')).toHaveCount(3);
    await expect(page.getByText('Chưa có plan đang áp dụng.')).toBeVisible();
    await expect(page.getByText(/Chưa có mốc hợp lệ/)).toBeVisible();
    await expect(page.getByText('Chỉ để theo dõi xu hướng tải')).toBeVisible();
    await expect(page.getByText(/vùng an toàn/i)).toHaveCount(0);
    await expectNoSeriousA11yViolations(page);
  });

  test('có dữ liệu: hiện số do app tính, theo kiểu Việt Nam', async ({
    page,
    context,
    baseURL,
  }) => {
    await signInForTest(context, baseURL ?? '', { displayName: 'Người dùng chỉ số' });
    await page.route('**/api/insights', (route) =>
      route.fulfill({
        json: {
          today: '2026-12-17',
          health: {
            restingHr: { last7: { mean: 48, days: 7 }, last28: { mean: 50, days: 26 } },
            hrvMs: { last7: { mean: 57, days: 6 }, last28: null },
            sleepDurationS: { last7: { mean: 25_500, days: 7 }, last28: null },
          },
          load: { last7Km: 31.5, weeklyAvg28Km: 30, ratio: 1.05 },
          predictions: {
            benchmark: { date: '2026-12-15', distanceM: 5000, timeS: 1278, hot: true },
            avgWeeklyKm: 32.4,
            items: [
              { distanceM: 5000, status: 'predicted', timeS: 1278, method: 'benchmark' },
              { distanceM: 10000, status: 'predicted', timeS: 2683, method: 'riegel' },
              { distanceM: 21097.5, status: 'predicted', timeS: 5926, method: 'riegel' },
              {
                distanceM: 42195,
                status: 'predicted',
                timeS: 12_900,
                method: 'marathon_model_1',
              },
            ],
          },
          predictionsHidden: null,
          review: {
            plan: { id: 'plan-1', name: 'HM tháng 3' },
            from: '2026-12-01',
            through: '2026-12-17',
            plannedWorkouts: 9,
            matchedWorkouts: 7,
            plannedKm: 70,
            actualKm: 66.4,
            byPurpose: [
              {
                purpose: 'lactate_threshold',
                planned: 2,
                matched: 2,
                allPass: 1,
                flagged: 0,
                failed: 1,
                insufficient: 0,
              },
            ],
          },
        },
      }),
    );
    await page.goto('/insights');
    await expect(page.getByText('48 bpm')).toBeVisible();
    await expect(page.getByText('TB 7 ngày (7 ngày đo) · TB 28 ngày 50 bpm')).toBeVisible();
    await expect(page.getByText('7h05')).toBeVisible();
    await expect(page.getByText('1,05', { exact: true })).toBeVisible();
    await expect(page.getByText(/31,5 km/)).toBeVisible();
    const predictions = page.getByRole('list', { name: 'Dự đoán theo cự ly' });
    await expect(predictions.getByText('44:43')).toBeVisible();
    await expect(predictions.getByText('3:35:00')).toBeVisible();
    await expect(page.getByText(/Riegel \(k = 1,07\)/)).toBeVisible();
    await expect(page.getByText(/Mốc chạy lúc nóng/)).toBeVisible();
    await expect(page.getByText(/không chỉnh theo đường khó hay nhanh/)).toBeVisible();
    const table = page.getByRole('table', { name: 'Kết quả theo loại bài' });
    await expect(table.getByRole('row', { name: /Chạy ngưỡng \(T\) 2\/2 1 0 1/ })).toBeVisible();
    await expect(page.getByText('66,4 km')).toBeVisible();
    await expect(page.getByText(/vùng an toàn/i)).toHaveCount(0);
    await expectNoSeriousA11yViolations(page);
  });

  test('PAR-Q+ dương: không hiện dự đoán thành tích', async ({ page, context, baseURL }) => {
    await signInForTest(context, baseURL ?? '', { displayName: 'Người dùng chỉ số' });
    const empty = { last7: null, last28: null };
    await page.route('**/api/insights', (route) =>
      route.fulfill({
        json: {
          today: '2026-12-17',
          health: { restingHr: empty, hrvMs: empty, sleepDurationS: empty },
          load: { last7Km: 0, weeklyAvg28Km: 0, ratio: null },
          predictions: null,
          predictionsHidden: 'par_q',
          review: null,
        },
      }),
    );
    await page.goto('/insights');
    await expect(page.getByText(/PAR-Q\+ có câu trả lời "Có"/)).toBeVisible();
    await expect(page.getByRole('list', { name: 'Dự đoán theo cự ly' })).toHaveCount(0);
    await expectNoSeriousA11yViolations(page);
  });
});
