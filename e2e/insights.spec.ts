import { expect, test } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './helpers/a11y';
import { signInForTest } from './helpers/auth';

/** Phần T64 của `/api/insights`: 5 tuần heatmap tính từ thứ Hai 2026-11-16 tới tuần chứa 17/12. */
function extras(loads: Record<string, number> = {}, vo2: (number | null)[] = []) {
  const start = Date.UTC(2026, 10, 16);
  const iso = (days: number) => new Date(start + days * 86_400_000).toISOString().slice(0, 10);
  const weeks = Array.from({ length: 5 }, (_, w) => {
    const days = Array.from({ length: 7 }, (_, d) => {
      const date = iso(7 * w + d);
      const load = loads[date] ?? null;
      return { date, load, runs: load === null ? 0 : 1, missingRpe: 0 };
    });
    return { weekStart: iso(7 * w), days, total: days.reduce((t, { load }) => t + (load ?? 0), 0) };
  });
  const values = Object.values(loads);
  const hardest = [...weeks].sort((a, b) => b.total - a.total)[0];
  const vo2Weeks = Array.from({ length: 6 }, (_, w) => ({
    weekStart: iso(7 * (w - 1)),
    value: vo2[w] ?? null,
  }));
  const lastVo2 = [...vo2Weeks].reverse().find(({ value }) => value !== null);
  return {
    vo2max: {
      latest: lastVo2 ? { date: '2026-12-15', value: lastVo2.value } : null,
      weeks: vo2Weeks,
    },
    hrvBand: values.length ? { lowMs: 48, highMs: 58, baselineNights: 40 } : null,
    loadHeatmap: {
      weeks,
      maxDayLoad: values.length ? Math.max(...values) : 0,
      hardestWeekStart: values.length && hardest ? hardest.weekStart : null,
    },
  };
}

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
          ...extras({ '2026-12-08': 420, '2026-12-15': 200 }, [50.4, null, null, null, null, 52]),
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
    await expect(
      page.getByText('TB 7 ngày trước (7 ngày đo) · TB 28 ngày trước 50 bpm'),
    ).toBeVisible();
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
    await expect(page.getByText(/Dải HRV bình thường của bạn: 48–58 ms/)).toBeVisible();
    const vo2 = page.getByRole('region', { name: 'VO2 max chạy bộ' });
    await expect(vo2.getByText('52', { exact: true }).first()).toBeVisible();
    await expect(vo2.getByText(/\+1,6 so với tuần/)).toBeVisible();
    const heat = page.getByRole('region', { name: 'Độ khó từng ngày' });
    await expect(heat.getByText('Tuần nặng nhất: tuần từ 07/12.')).toBeVisible();
    await expect(heat.getByRole('table', { name: /Điểm tải theo ngày/ })).toBeAttached();
    await expect(page.getByText(/vùng an toàn/i)).toHaveCount(0);
    // T68: không phần tử nào kéo trang rộng hơn màn hình (iOS sẽ thu nhỏ cả trang).
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      ),
    ).toBeLessThanOrEqual(0);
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
          ...extras(),
          review: null,
        },
      }),
    );
    await page.goto('/insights');
    await expect(page.getByText(/PAR-Q\+ có câu trả lời "Có"/)).toBeVisible();
    await expect(page.getByRole('list', { name: 'Dự đoán theo cự ly' })).toHaveCount(0);
    await expectNoSeriousA11yViolations(page);
  });

  test('Hôm nay (T25): bài hôm nay, tín hiệu hồi phục và tuần này', async ({
    page,
    context,
    baseURL,
  }) => {
    await signInForTest(context, baseURL ?? '', { displayName: 'Người dùng hôm nay' });
    const days = ['14', '15', '16', '17', '18', '19', '20'].map((d, index) => ({
      date: `2026-12-${d}`,
      plannedKm: [0, 8, 0, 10, 0, 6, 16][index]!,
      actualKm: [0, 8.4, 3, 0, 0, 0, 0][index]!,
    }));
    await page.route('**/api/insights/today', (route) =>
      route.fulfill({
        json: {
          today: '2026-12-17',
          plan: { id: 'plan-1', name: 'HM tháng 3', week: { number: 2, total: 12 } },
          workout: {
            purpose: 'lactate_threshold',
            title: null,
            distanceM: 10000,
            durationS: 3300,
            paced: true,
            hard: true,
          },
          week: { days, plannedKm: 40, actualKm: 11.4, plannedSessions: 4, doneSessions: 1 },
          signals: {
            sleepDurationS: {
              last: 18_600,
              avg7: { mean: 25_200, days: 7 },
              series: [...Array.from({ length: 13 }, () => 25_200), 18_600],
            },
            hrvMs: {
              last: 41,
              avg7: { mean: 52, days: 6 },
              series: [...Array.from({ length: 13 }, (_, i) => (i % 3 ? 52 : null)), 41],
            },
            restingHr: {
              last: 54,
              avg7: null,
              series: [...Array.from({ length: 13 }, () => null), 54],
            },
          },
          readiness: {
            level: 'moderate',
            hrv: null,
            restingHr: null,
            sleep: { mean7S: 22_000, flagged: true },
            canPropose: false,
          },
        },
      }),
    );
    await page.goto('/');
    await expect(page.getByText('Thứ Năm 17/12/2026 · Tuần 2/12')).toBeVisible();
    const workout = page.getByRole('region', { name: 'Bài hôm nay' });
    await expect(workout.getByText('Chạy ngưỡng (T)')).toBeVisible();
    await expect(workout.getByText('Bài nặng')).toBeVisible();
    await expect(workout.getByText('10 km · khoảng 55 phút')).toBeVisible();
    const signals = page.getByRole('region', { name: 'Tín hiệu hồi phục' });
    await expect(signals.getByText('5h10')).toBeVisible();
    await expect(signals.getByText('TB 7 ngày trước: 52 ms')).toBeVisible();
    await expect(signals.getByText('Chưa đủ 4 ngày đo để so')).toBeVisible();
    await expect(page.getByText(/\/ 100/)).toHaveCount(0);
    const readiness = page.getByRole('region', { name: 'Mức sẵn sàng' });
    await expect(readiness.getByText('Vừa', { exact: true })).toBeVisible();
    await expect(readiness.getByText(/Giấc ngủ TB 7 đêm 6h07: dưới 7 giờ/)).toBeVisible();
    await expect(readiness.getByRole('button')).toHaveCount(0);
    // T77: lời khuyên theo mức Vừa và bài nặng, cùng ảnh hưởng của giấc ngủ thiếu.
    await expect(
      readiness.getByText(/^Tập được theo plan\. Khởi động kỹ; nếu thấy nặng hơn bình thường/),
    ).toBeVisible();
    const impacts = readiness.getByRole('region', { name: 'Ảnh hưởng tới bạn' });
    await expect(impacts.getByRole('listitem')).toHaveCount(1);
    await expect(impacts.getByText(/^Ngủ thiếu: bài tập thấy nặng hơn/)).toBeVisible();
    // T66: mũi tên so với TB 7 ngày, đường xu hướng 14 ngày, biểu tượng trạng thái từng dòng.
    await expect(signals.getByText('thấp hơn trung bình 7 ngày trước')).toHaveCount(2);
    await expect(signals.locator('svg polyline')).not.toHaveCount(0);
    await expect(readiness.getByText('Cần để ý:')).toBeAttached();
    await expect(readiness.getByText('Mức này tính thế nào')).toBeVisible();
    await page.screenshot({ path: test.info().outputPath('today.png'), fullPage: true });
    const week = page.getByRole('region', { name: 'Tuần này' });
    await expect(week.getByText('11,4 km / 40 km · 1 / 4 buổi')).toBeVisible();
    await expect(week.getByRole('table', { name: 'Km theo ngày trong tuần' })).toBeAttached();
    await expectNoSeriousA11yViolations(page);
  });

  test('Hôm nay (T77): lời khuyên theo mức sẵn sàng và bài hôm nay', async ({
    page,
    context,
    baseURL,
  }) => {
    await signInForTest(context, baseURL ?? '', { displayName: 'Người dùng hôm nay' });
    const empty = { last: null, avg7: null, series: Array.from({ length: 14 }, () => null) };
    const weekDays = ['14', '15', '16', '17', '18', '19', '20'].map((d) => ({
      date: `2026-12-${d}`,
      plannedKm: 0,
      actualKm: 0,
    }));
    const hardWorkout = {
      purpose: 'vo2max',
      title: null,
      distanceM: 9000,
      durationS: 3000,
      paced: true,
      hard: true,
    };
    const cases = [
      {
        workout: hardWorkout,
        readiness: {
          level: 'low',
          hrv: {
            status: 'low',
            mean7Ms: 40,
            lowMs: 48,
            highMs: 60,
            nights7: 7,
            baselineNights: 40,
          },
          restingHr: { mean7: 58, baseline: 51, flagged: true },
          sleep: { mean7S: 26_000, flagged: false },
          canPropose: true,
        },
        advice:
          'Nên ưu tiên hồi phục: đổi bài nặng thành chạy nhẹ hoặc nghỉ. Bấm tạo đề xuất bên dưới.',
        impacts: 2,
      },
      {
        workout: { ...hardWorkout, purpose: 'aerobic_endurance', hard: false },
        readiness: {
          level: 'high',
          hrv: null,
          restingHr: { mean7: 50, baseline: 51, flagged: false },
          sleep: { mean7S: 27_000, flagged: false },
          canPropose: false,
        },
        advice: 'Cơ thể đã hồi phục tốt. Chạy nhẹ đúng cường độ, đừng tranh thủ chạy nhanh hơn.',
        impacts: 0,
      },
      {
        workout: null,
        readiness: { level: null, hrv: null, restingHr: null, sleep: null, canPropose: false },
        advice:
          'Tập theo plan và nghe cơ thể. Đeo đồng hồ khi ngủ thêm vài đêm để app so được với chính bạn.',
        impacts: 0,
      },
    ];
    for (const { workout, readiness, advice, impacts } of cases) {
      await page.unrouteAll();
      await page.route('**/api/insights/today', (route) =>
        route.fulfill({
          json: {
            today: '2026-12-17',
            plan: { id: 'plan-1', name: 'HM tháng 3', week: { number: 2, total: 12 } },
            workout,
            week: {
              days: weekDays,
              plannedKm: 0,
              actualKm: 0,
              plannedSessions: 0,
              doneSessions: 0,
            },
            signals: { sleepDurationS: empty, hrvMs: empty, restingHr: empty },
            readiness,
          },
        }),
      );
      await page.goto('/');
      const card = page.getByRole('region', { name: 'Mức sẵn sàng' });
      await expect(card.getByText(advice, { exact: true })).toBeVisible();
      await expect(
        card.getByRole('region', { name: 'Ảnh hưởng tới bạn' }).getByRole('listitem'),
      ).toHaveCount(impacts);
      await expectNoSeriousA11yViolations(page);
    }
  });

  test('Hôm nay: người mới chưa có plan', async ({ page, context, baseURL }) => {
    await signInForTest(context, baseURL ?? '', { displayName: 'Người dùng hôm nay' });
    await page.goto('/');
    await expect(page.getByText('Chưa có plan đang áp dụng.')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Mở Plan' })).toHaveAttribute('href', '/plans');
    await expectNoSeriousA11yViolations(page);
  });
});
