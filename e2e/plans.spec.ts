import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  PLAN_IMPORT_DAYS,
  PLAN_IMPORT_MAX_BYTES,
  PlanDetailSchema,
  PlanImportV1Schema,
  PlanPreviewSchema,
  WorkoutEditorSchema,
  WorkoutPushOverviewSchema,
  type PlanDetail,
} from '../packages/contracts/src/index';
import { expectNoSeriousA11yViolations } from './helpers/a11y';
import { signInForTest } from './helpers/auth';
import { pickRaceDate } from './helpers/race-date';
import { PREVIEW_URL } from './helpers/urls';

const changeDay = (date: string, days: number) => {
  const day = new Date(`${date}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + days);
  return day.toISOString().slice(0, 10);
};

async function prepare(page: Page, baseURL: string, raceInDays: number) {
  const { sessionId } = await signInForTest(page.context(), baseURL);
  const headers = { Cookie: `__Host-session=${sessionId}`, Origin: new URL(baseURL).origin };
  const seed = await page.request.post(`${baseURL}/api/__test__/plan-training`, { headers });
  expect(seed.status()).toBe(200);
  const { today } = (await seed.json()) as { today: string };
  await page.clock.setFixedTime(new Date(`${today}T12:00:00+07:00`));
  const date = changeDay(today, raceInDays);
  const profile = await page.request.patch(`${baseURL}/api/profile`, {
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
    has: page.getByText('Chấn thương 6 tháng', { exact: true }),
  });
  await injury.getByRole('button').click();
  const editor = page.getByRole('dialog', { name: 'Chấn thương 6 tháng' });
  await editor.getByRole('button', { name: 'Lưu xác nhận' }).click();
  await expect(editor).toBeHidden();
  await expect(injury.getByText('Đủ', { exact: true })).toBeVisible();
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
  // Ô 44 px nằm ở toạ độ lẻ pixel có thể đo ra 43,9999: chỉ bỏ qua sai số dấu phẩy động.
  expect(box?.width).toBeGreaterThanOrEqual(44 - 0.01);
  expect(box?.height).toBeGreaterThanOrEqual(44 - 0.01);
  await expectNoSeriousA11yViolations(page);
}

async function openNewPlan(page: Page) {
  await page.getByRole('button', { name: 'Tạo plan mới', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Tạo plan mới', exact: true });
  await expect(sheet).toBeVisible();
  return sheet;
}

async function expectNarrowLayout(page: Page, panel?: Locator) {
  const viewport = page.viewportSize();
  if (!viewport) throw new Error('Thiếu kích thước viewport');
  await page.setViewportSize({ width: 375, height: 812 });
  try {
    await expect.poll(() => page.evaluate(() => document.documentElement.clientWidth)).toBe(375);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
    if (panel) {
      await expect(panel).toBeInViewport({ ratio: 1 });
      await expect
        .poll(() => panel.evaluate((node) => node.scrollWidth - node.clientWidth))
        .toBe(0);
    }
  } finally {
    await page.setViewportSize(viewport);
  }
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
  await (await openNewPlan(page)).getByRole('button', { name: /^Plan chuẩn/ }).click();
  await expect(page).toHaveURL(/\/plans\/new$/);
  await page.getByLabel('Tên plan').fill('Mùa chạy 10K');
  await expect(page.getByRole('radio', { name: '10K', exact: true })).toBeChecked();
  await axeAndTouch(page, 'Tiếp tục');
  for (const step of [2, 3, 4]) {
    await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
    await expect(page.getByText(`Bước ${step}/4`, { exact: true })).toBeVisible();
  }
  await axeAndTouch(page, 'Kiểm tra dữ liệu lập plan');
  await page.getByRole('button', { name: 'Kiểm tra dữ liệu lập plan' }).click();
  const attempt = await ready(page);
  await expect(page.getByText('Bước 4/4', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Mùa chạy 10K', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Cự ly 10K' })).toBeVisible();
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
  await expect(page.getByText('Đang áp dụng', { exact: true })).toBeVisible();
  await expect(
    page
      .getByRole('region', { name: 'Các tuần', exact: true })
      .getByText('Tuần này', { exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Ngày race' })).toBeVisible();
  await expectNoSeriousA11yViolations(page);
  const sidebarPlan = page.getByRole('link', { name: /Plan đang chạy.*Mùa chạy 10K/ });
  if (testInfo.project.name === 'desktop') await expect(sidebarPlan).toBeVisible();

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
  const activationPath = `/api/plans/${draft.id}/activate`;
  const activationRequests: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === activationPath)
      activationRequests.push(request.method());
  });
  await page.getByRole('button', { name: 'Kích hoạt plan', exact: true }).click();
  const confirmation = page.getByRole('alertdialog', { name: 'Thay plan đang áp dụng?' });
  await expect(confirmation.getByText(/Mùa chạy 10K.*Lưu trữ/)).toBeVisible();
  await confirmation.getByRole('button', { name: 'Huỷ', exact: true }).click();
  await expect(confirmation).toBeHidden();
  expect(activationRequests).toEqual([]);
  await expect(page.getByRole('button', { name: 'Kích hoạt plan', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Kích hoạt plan', exact: true }).click();
  await confirmation.getByRole('button', { name: 'Thay plan', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/plans/${draft.id}$`));
  expect(activationRequests).toEqual(['POST']);
  if (testInfo.project.name === 'desktop') {
    await expect(sidebarPlan).toBeHidden();
    await expect(page.getByRole('link', { name: /Plan đang chạy.*Race kế tiếp/ })).toBeVisible();
  }
  await page.getByRole('main').getByRole('link', { name: 'Plan', exact: true }).click();
  const main = page.getByRole('main');
  await expect(main.getByRole('link', { name: /Race kế tiếp/ })).toBeVisible();
  await expect(main.getByRole('link', { name: /Mùa chạy 10K/ })).toBeVisible();
  await expect(page.getByText('Lưu trữ', { exact: true })).toBeVisible();
});

test('Crazy lưu lịch đã xem và đi qua cùng cổng kích hoạt', async ({ page, baseURL }) => {
  const { date } = await prepare(page, baseURL ?? '', 24);
  await page.goto('/plans');
  await (await openNewPlan(page)).getByRole('button', { name: /^Crazy mode/ }).click();
  await page.getByRole('radio', { name: '10K', exact: true }).check();
  await pickRaceDate(page, date);
  await page.getByRole('button', { name: 'Bổ sung dữ liệu lập plan', exact: true }).click();
  await ready(page);
  await page.getByRole('radio', { name: 'Dùng lại', exact: true }).check();
  await page.getByRole('button', { name: 'Xem mốc thành tích' }).click();
  await page.getByRole('button', { name: 'Tính mục tiêu' }).click();
  await page.getByRole('radio', { name: /^An toàn/ }).check();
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

  // T73: huỷ plan đang áp dụng (chấn thương giữa chừng) rồi xoá hẳn.
  const planUrl = page.url().replace(/\/check$/, '');
  await page.goto(planUrl);
  await expect(page.getByText('Đang áp dụng', { exact: true })).toBeVisible();
  const planAction = async (name: string) => {
    const menu = page.getByRole('button', { name: 'Tuỳ chọn plan' });
    if (await menu.isVisible()) await menu.click();
    await page.getByRole('button', { name, exact: true }).click();
  };
  await planAction('Huỷ plan');
  const cancel = page.getByRole('alertdialog', { name: 'Huỷ plan?' });
  await expect(cancel.getByText(/gỡ khỏi intervals\.icu/)).toBeVisible();
  await cancel.getByRole('button', { name: 'Huỷ plan', exact: true }).click();
  await expect(page.getByText('Lưu trữ', { exact: true })).toBeVisible();
  await planAction('Xoá plan');
  const remove = page.getByRole('alertdialog', { name: 'Xoá plan?' });
  await remove.getByRole('button', { name: 'Xoá plan', exact: true }).click();
  await expect(page).toHaveURL(/\/plans$/);
  await expect(page.getByText(/Crazy 10K/)).toHaveCount(0);
});

test('quay lại bước mục tiêu giữ tên và lựa chọn, qua axe tối ở 375 px', async ({
  page,
  baseURL,
}) => {
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 375, height: 812 });
  await prepare(page, baseURL ?? '', 74);
  await page.goto('/plans/new');
  const next = page.getByRole('button', { name: 'Tiếp tục', exact: true });
  await page.getByLabel('Tên plan').fill('Plan mùa xuân');
  await page.getByRole('radio', { name: '5K', exact: true }).check();
  await expectNoSeriousA11yViolations(page);
  await next.click();
  await expect(page.getByText('Bước 2/4')).toBeVisible();
  await page.getByRole('checkbox', { name: 'Thứ Hai' }).check();
  await page.getByRole('button', { name: 'Thứ Hai Chọn thời lượng' }).click();
  const duration = page.getByRole('dialog', { name: 'Thứ Hai' });
  await duration.getByRole('radio', { name: '45', exact: true }).check();
  await expectNoSeriousA11yViolations(page);
  await duration.getByRole('button', { name: 'Chọn 45 phút' }).click();
  await expectNoSeriousA11yViolations(page);
  await page.getByRole('button', { name: 'Mục tiêu', exact: true }).click();
  await expect(page.getByLabel('Tên plan')).toHaveValue('Plan mùa xuân');
  await expect(page.getByRole('radio', { name: '5K', exact: true })).toBeChecked();
  await next.click();
  await expect(page.getByRole('button', { name: 'Thứ Hai 45 phút' })).toBeVisible();
  await next.click();
  await expect(page.getByText('Bước 3/4')).toBeVisible();
  await expectNoSeriousA11yViolations(page);
  await next.click();
  await expect(page.getByText('Bước 4/4')).toBeVisible();
  await expectNoSeriousA11yViolations(page);
  await expectNarrowLayout(page);
});

test('lưu nháp: mất mạng gửi lại cùng mã, xung đột thì khoá tới khi có hồ sơ mới', async ({
  page,
  baseURL,
}) => {
  test.slow();
  const { headers, date } = await prepare(page, baseURL ?? '', 66);
  await page.goto('/plans/new');
  await page.getByLabel('Tên plan').fill('Plan xung đột');
  for (const step of [2, 3, 4]) {
    await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
    await expect(page.getByText(`Bước ${step}/4`, { exact: true })).toBeVisible();
  }
  await page.getByRole('button', { name: 'Kiểm tra dữ liệu lập plan' }).click();
  const attempt = await ready(page);
  const preview = page.getByRole('button', { name: 'Xem trước plan', exact: true });
  await preview.click();
  const save = page.getByRole('button', { name: 'Lưu bản nháp', exact: true });
  await expect(save).toBeVisible();

  const sent: unknown[] = [];
  page.on('request', (request) => {
    if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/plans')
      sent.push(request.postDataJSON());
  });
  await page.route('**/api/plans?*', (route) => route.abort(), { times: 1 });
  await save.click();
  await expect(page.getByRole('alert')).toBeVisible();

  const changed = await page.request.patch(`/api/profile?attemptId=${attempt}`, {
    headers,
    data: { race: { distanceM: 10000, date, startTime: '05:30', elevationGainM: 55 } },
  });
  expect(changed.status()).toBe(200);
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(
    '**/api/profile/plan-data?*',
    async (route) => {
      const response = await route.fetch({ headers: { ...route.request().headers(), ...headers } });
      expect(response.status()).toBe(200);
      await gate;
      await route.fulfill({ response });
    },
    { times: 1 },
  );
  const conflict = page.waitForResponse(
    (response) => new URL(response.url()).pathname === '/api/plans',
  );
  await save.click();
  expect((await conflict).status()).toBe(409);
  expect(sent).toHaveLength(2);
  expect(sent[1]).toEqual(sent[0]);
  await expect(preview).toBeDisabled();
  release();
  await expect(preview).toBeEnabled();
  await expect(page.getByText('05:30 · 55 m leo dốc')).toBeVisible();
  await page.getByRole('button', { name: /^Cự ly/ }).click();
  await expect(page.getByLabel('Tổng leo dốc (m)')).toHaveValue('55');
});

async function enterImport(page: Page, baseURL: string) {
  const { headers } = await prepare(page, baseURL, 66);
  await page.goto('/plans/data');
  const attempt = await ready(page);
  await page.getByRole('button', { name: 'Tạo bản nháp', exact: true }).click();
  await page.getByRole('main').locator('a[href="/plans"]:visible').click();
  await (await openNewPlan(page)).getByRole('link', { name: /^Nhập plan có sẵn/ }).click();
  await expect(page).toHaveURL(/\/plans\/import$/);
  const response = await page.request.post(`/api/plans/preview?attemptId=${attempt}`, {
    headers,
    data: { kind: 'normal', name: 'Lịch mẫu cho kiểm thử' },
  });
  expect(response.status()).toBe(200);
  const { plan, startDate } = PlanPreviewSchema.parse(await response.json());
  const types: Record<string, string> = {
    recovery: 'recovery',
    long_endurance: 'long',
    lactate_threshold: 'tempo',
    vo2max: 'interval',
    race_specific: 'race_specific',
  };
  const doc = PlanImportV1Schema.parse({
    format: 'runplanner.plan/v1',
    name: 'Lịch import 10K',
    start_date: startDate,
    goal: { distance_m: plan.race.distanceM, race_date: plan.race.date },
    weeks: plan.weeks.map(({ workouts }, i) => ({
      week: i + 1,
      workouts: workouts.map(({ date, purpose, segments }) => ({
        day: PLAN_IMPORT_DAYS[(new Date(date).getUTCDay() + 6) % 7],
        kind: types[purpose] ?? 'easy',
        title: 'Bài nhập <thử>',
        steps: segments.map(({ zone, distanceM }) => ({ zone, distance_m: distanceM })),
      })),
    })),
  });
  return { doc, headers };
}

test('dán JSON lỗi, sửa, kiểm tra, xem lại nháp và kích hoạt import', async ({ page, baseURL }) => {
  test.slow();
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { readText: () => Promise.resolve('{') },
    });
  });
  const { doc, headers } = await enterImport(page, baseURL ?? '');
  // Bỏ một bài E của tuần 2: chạy dài giữ nguyên thời lượng nhưng chiếm phần lớn km tuần (T76).
  const week2 = doc.weeks[1]!;
  const easyIndex = week2.workouts.findIndex((run) => run.kind === 'easy');
  if (easyIndex < 0) throw new Error('Thiếu bài E để bỏ');
  week2.workouts.splice(easyIndex, 1);
  const warning = page
    .getByRole('region', { name: 'Cảnh báo', exact: true })
    .getByText(/^Tuần 2 · .*: chạy dài chiếm \d+(,\d)?% km tuần, nên tối đa \d+(,\d)?%\.$/);
  const text = JSON.stringify(doc);
  const input = page.getByLabel('JSON plan');
  const check = page.getByRole('button', { name: 'Kiểm tra', exact: true });
  const save = page.getByRole('button', { name: 'Lưu thành bản nháp', exact: true });
  await page.getByRole('button', { name: 'Dán từ clipboard', exact: true }).click();
  await expect(input).toHaveValue('{');
  await check.click();
  await expect(page.getByRole('alert')).toContainText('JSON hoặc mã hoá UTF-8 không hợp lệ.');
  await expect(save).toBeDisabled();
  await input.fill(text);
  await check.click();
  const weeks = page.getByRole('table', { name: 'Xem trước lịch tuần' });
  await expect(weeks).toBeVisible();
  // Km tuần chỉ có tối đa một số lẻ, dạng `11,4 km`.
  for (const km of await weeks.getByRole('cell', { name: / km$/ }).allTextContents())
    expect(km).toMatch(/^\d+(,\d)? km$/);
  await expect(page.getByText('15/15')).toBeVisible();
  await expect(warning).toBeVisible();
  await axeAndTouch(page, 'Lưu thành bản nháp');
  await input.fill(text + ' ');
  await expect(save).toBeDisabled();
  await check.click();
  const importPath = '/api/plans/import';
  const saveRequests: { key: string | undefined; revision: string | undefined }[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname !== importPath || request.method() !== 'POST') return;
    saveRequests.push({
      key: request.headers()['idempotency-key'],
      revision: request.headers()['if-match'],
    });
  });
  let committedId: string | undefined;
  await page.route(
    (url) => url.pathname === importPath,
    async (route) => {
      const response = await route.fetch({ headers: { ...route.request().headers(), ...headers } });
      expect(response.status()).toBe(201);
      committedId = PlanDetailSchema.parse(await response.json()).id;
      await route.abort();
    },
    { times: 1 },
  );
  await save.click();
  await expect(page.getByRole('alert')).toContainText('Chưa nhận được phản hồi từ máy chủ.');
  await expect(save).toBeEnabled();
  await save.click();
  await expect(page).toHaveURL(/\/plans\/[a-f0-9-]{36}$/);
  expect(committedId).toBeTruthy();
  expect(new URL(page.url()).pathname).toBe(`/plans/${committedId}`);
  expect(saveRequests).toHaveLength(2);
  expect(saveRequests[0]?.key).toMatch(/^[a-f0-9-]{36}$/);
  expect(saveRequests[0]?.revision).toBeTruthy();
  expect(saveRequests[1]).toEqual(saveRequests[0]);
  await expect(page.getByRole('heading', { level: 1, name: doc.name })).toBeVisible();
  await expect(page.getByText('Plan nhập từ file không được cộng phần tiến bộ.')).toBeVisible();
  await openPlanOptions(page);
  await page.getByRole('link', { name: 'Xem lại bản nháp' }).click();
  await expect(page).toHaveURL(/\/plans\/import\?draft=/);
  await expect(input).toHaveValue(JSON.stringify(doc, null, 2));
  await page.getByRole('link', { name: /Bản nháp/ }).click();
  await openPlanOptions(page);
  await page.getByRole('link', { name: 'Kiểm tra plan', exact: true }).click();
  await expect(warning).toBeVisible();
  await expectNoSeriousA11yViolations(page);
  await page.getByRole('button', { name: 'Kích hoạt plan', exact: true }).click();
  await expect(page.getByText('Đang áp dụng', { exact: true })).toBeVisible();
  await openWeek(page, 1);
  await expect(
    page
      .getByText(/Bài nhập <thử>/)
      .filter({ visible: true })
      .first(),
  ).toBeVisible();
});

test('chọn file JSON, bỏ qua phản hồi cũ và tắt lưu khi có Chặn', async ({ page, baseURL }) => {
  test.slow();
  const { doc } = await enterImport(page, baseURL ?? '');
  await expectNarrowLayout(page);
  const input = page.getByLabel('JSON plan');
  const check = page.getByRole('button', { name: 'Kiểm tra', exact: true });
  async function selectFile(buffer: Buffer) {
    const selected = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Chọn file', exact: true }).click();
    await (await selected).setFiles({ name: 'plan.json', mimeType: 'application/json', buffer });
  }
  await selectFile(Buffer.alloc(PLAN_IMPORT_MAX_BYTES + 1));
  await expect(page.getByText('JSON vượt quá 256 KiB.')).toBeVisible();
  const valid = JSON.stringify(doc);
  await selectFile(Buffer.from(valid));
  await expect(input).toHaveValue(valid);
  let release!: () => void;
  const canDeliver = new Promise<void>((resolve) => {
    release = resolve;
  });
  let received!: (status: number) => void;
  const oldReady = new Promise<number>((resolve) => {
    received = resolve;
  });
  const pattern = '**/api/plans/import/preview?*';
  await page.route(
    pattern,
    async (route) => {
      const response = await route.fetch();
      received(response.status());
      await canDeliver;
      await route.fulfill({ response });
    },
    { times: 1 },
  );
  try {
    await check.click();
    expect(await oldReady).toBe(200);
    for (const week of doc.weeks.slice(-2)) week.workouts = [];
    await input.fill(JSON.stringify(doc));
    await check.click();
    await expect(page.getByText('Có quy tắc Chặn chưa đạt.')).toBeVisible();
    const oldResponse = page.waitForResponse((response) => response.request().postData() === valid);
    release();
    await oldResponse;
    await expect(page.getByText('Có quy tắc Chặn chưa đạt.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Lưu thành bản nháp' })).toBeDisabled();
    await expectNoSeriousA11yViolations(page);
  } finally {
    release();
  }
});

async function saveDraft(
  page: Page,
  baseURL: string,
  headers: Record<string, string>,
  attempt: string,
  name: string,
) {
  const request = { kind: 'normal', name };
  const preview = await page.request.post(`${baseURL}/api/plans/preview?attemptId=${attempt}`, {
    headers,
    data: request,
  });
  expect(preview.status()).toBe(200);
  const { revision } = PlanPreviewSchema.parse(await preview.json());
  const saved = await page.request.post(`${baseURL}/api/plans?attemptId=${attempt}`, {
    headers,
    data: { ...request, revision, saveId: crypto.randomUUID() },
  });
  expect(saved.status()).toBe(201);
  return PlanDetailSchema.parse(await saved.json());
}

async function seedPlans(page: Page, baseURL: string, name: string) {
  const { headers } = await prepare(page, baseURL, 66);
  await page.goto(`${baseURL}/plans/data`);
  const attempt = await ready(page);
  const draft = await saveDraft(page, baseURL, headers, attempt, name);
  const active = await page.request.post(`${baseURL}/api/plans/${draft.id}/activate`, {
    headers: { ...headers, 'If-Match': `"${draft.revision}"` },
    data: { expectedActive: null },
  });
  expect(active.status()).toBe(200);
  return { plan: PlanDetailSchema.parse(await active.json()), headers, attempt };
}

async function activePlan(page: Page, baseURL: string, name: string) {
  return (await seedPlans(page, baseURL, name)).plan;
}

async function openPlanOptions(page: Page) {
  if ((page.viewportSize()?.width ?? 0) < 900) {
    await page.getByRole('button', { name: 'Tuỳ chọn plan', exact: true }).click();
  }
}

async function openWeek(page: Page, week: number) {
  const button = page.getByRole('button', { name: new RegExp(`^Tuần ${week} ·`) });
  await expect(button).toBeVisible();
  if ((await button.getAttribute('aria-expanded')) !== 'true') await button.click();
  await expect(button).toHaveAttribute('aria-expanded', 'true');
}

async function intervalTrigger(page: Page, plan: PlanDetail, origin = '') {
  const week = plan.plan.weeks.findIndex(({ workouts }) =>
    workouts.some(({ purpose }) => purpose === 'vo2max'),
  );
  const date = plan.plan.weeks[week]?.workouts.find(({ purpose }) => purpose === 'vo2max')?.date;
  if (!date) throw new Error('Plan thiếu bài biến tốc');
  await page.goto(`${origin}/plans/${plan.id}`);
  await openWeek(page, week + 1);
  const title = 'Chạy biến tốc (I)';
  const name = /Chạy biến tốc \(I\)/;
  return { trigger: page.getByRole('button', { name }).first(), title, date };
}

/** Mở tuần có bài biến tốc đầu tiên trong lịch rồi bấm Sửa bài. */
async function openInterval(page: Page, plan: PlanDetail, origin?: string) {
  const { trigger, title, date } = await intervalTrigger(page, plan, origin);
  await trigger.click();
  const [year, month, day] = date.split('-');
  await page
    .getByRole('dialog', { name: title, exact: true })
    .getByRole('link', { name: new RegExp(`^Sửa bài .+ ${day}/${month}/${year}$`) })
    .click();
  await expect(page.getByRole('heading', { level: 1, name: 'Sửa bài tập' })).toBeVisible();
}

test('sửa một bài của plan đang áp dụng, chỉ lưu được khi đạt quy tắc', async ({
  page,
  baseURL,
}) => {
  test.slow();
  await page.emulateMedia({ colorScheme: 'dark' });
  const plan = await activePlan(page, baseURL ?? '', 'Plan sửa bài');
  await openInterval(page, plan);
  const save = page.getByRole('button', { name: 'Lưu thay đổi', exact: true });
  const results = page.getByRole('region', { name: 'Kết quả sau khi sửa' });
  await expect(page.getByText('Chưa có thay đổi.')).toBeVisible();
  await expect(page.getByText(/gửi lên intervals\.icu được cập nhật theo/)).toBeVisible();
  await expect(save).toBeDisabled();

  // Một đoạn I quá dài: nói rõ quy tắc nào chặn và không cho lưu.
  const edit = page.getByRole('button', { name: /^Sửa bước Chạy / }).first();
  await edit.click();
  const sheet = page.getByRole('dialog', { name: 'Sửa bước', exact: true });
  const saveStep = sheet.getByRole('button', { name: 'Lưu bước', exact: true });
  const amount = sheet.getByLabel('Quãng đường (mét)', { exact: true });
  // Plan sinh theo ngày thật nên km tuần có thể sát ngưỡng V04: bản sửa hợp lệ giữ nguyên quãng đường.
  const unit = sheet.getByLabel('Đơn vị');
  const originalUnit = await unit.inputValue();
  const original = await sheet.locator('.workout-step-amount input').inputValue();
  await unit.selectOption('m');
  await amount.fill('9000');
  await expect(saveStep).toBeInViewport({ ratio: 1 });
  expect((await saveStep.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  await expectNoSeriousA11yViolations(page);
  await expectNarrowLayout(page, sheet);
  await saveStep.click();
  await expect(sheet).toBeHidden();
  await expect(results.getByRole('alert')).toContainText('V14 · Khối lượng pace T và I mỗi buổi');
  await expect(save).toBeDisabled();
  await expectNoSeriousA11yViolations(page);

  await edit.click();
  await amount.fill('');
  await expect(sheet.getByText('Nhập số nguyên, tối đa 100.000 mét.')).toBeVisible();
  await expect(saveStep).toBeDisabled();

  await amount.fill('400');
  await sheet.getByRole('button', { name: 'Tăng quãng đường (mét)', exact: true }).click();
  await expect(amount).toHaveValue('500');
  await sheet.getByRole('button', { name: 'Giảm quãng đường (mét)', exact: true }).click();
  await expect(amount).toHaveValue('400');
  await unit.selectOption(originalUnit);
  await sheet.locator('.workout-step-amount input').fill(original);
  await saveStep.click();
  await page.getByLabel('Tên bài').fill('Biến tốc nhẹ hơn');
  await expect(page.getByText('Có thể lưu.')).toBeVisible();
  await expect(results.getByText('15/15')).toBeVisible();
  await axeAndTouch(page, 'Lưu thay đổi');
  await expectNarrowLayout(page);
  let releaseSave!: () => void;
  const saving = new Promise<void>((resolve) => {
    releaseSave = resolve;
  });
  await page.route('**/api/plans/*/workouts/*', async (route) => {
    if (route.request().method() === 'PATCH') await saving;
    await route.fallback();
  });
  try {
    await save.click();
    await expect(page.getByText('Đang lưu bài tập…', { exact: true })).toBeVisible();
    const cancels = page.locator('button').filter({ hasText: /^Huỷ$/ });
    await expect(cancels).toHaveCount(2);
    await expect(cancels.nth(0)).toBeDisabled();
    await expect(cancels.nth(1)).toBeDisabled();
  } finally {
    releaseSave();
  }
  await expect(page).toHaveURL(new RegExp(`/plans/${plan.id}$`));
  await expect(page.getByText('Đang áp dụng', { exact: true })).toBeVisible();
  const reread = PlanDetailSchema.parse(
    await (await page.request.get(`/api/plans/${plan.id}`)).json(),
  );
  expect(reread.revision).not.toBe(plan.revision);
  expect(reread.workouts).toEqual(plan.workouts);
  const titles = reread.plan.weeks.flatMap(({ workouts }) => workouts.map(({ title }) => title));
  expect(titles.filter(Boolean)).toEqual(['Biến tốc nhẹ hơn']);
});

test('nhắc test lại khi preview miễn hạn mốc lúc sửa bài đang áp dụng', async ({
  page,
  baseURL,
}) => {
  test.slow();
  const plan = await activePlan(page, baseURL ?? '', 'Plan có mốc quá hạn');
  const paceReminder = page.getByText(
    'Mốc chạy đã quá 6 tuần. Pace vẫn theo mốc cũ, nên test lại.',
    { exact: true },
  );
  let confirmSnapshotPace = true;
  // Worker test kiểm mốc thật qua hai ngày; ở đây giả lập phản hồi để kiểm câu nhắc trên màn.
  await page.route('**/api/plans/*/workouts/*', async (route) => {
    const response = await route.fetch();
    const editor = WorkoutEditorSchema.parse(await response.json());
    await route.fulfill({
      response,
      json: { ...editor, expiredSnapshotBenchmarkAgeDays: confirmSnapshotPace ? 42 : undefined },
    });
  });
  await openInterval(page, plan);
  await expect(paceReminder).toBeVisible();
  confirmSnapshotPace = false;
  await page.reload();
  await expect(page.getByLabel('Tên bài')).toBeVisible();
  await page.route('**/workouts/*/preview*', async (route) => {
    const response = await route.fetch();
    const detail = PlanDetailSchema.parse(await response.json());
    const v01 = detail.check.results[0]!;
    v01.actual = 11;
    v01.threshold.min = 11;
    v01.benchmarkAgeWaiverDays = 42;
    await route.fulfill({ response, json: detail });
  });
  await page.getByLabel('Tên bài').fill('Tên mới');
  await expect(page.getByText(/Mốc thành tích quá hạn, được miễn khi sửa bài/)).toBeVisible();
  await expect(paceReminder).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Lưu thay đổi', exact: true })).toBeEnabled();
  await expectNoSeriousA11yViolations(page);
});

test('sang bổ sung dữ liệu rồi quay lại vẫn giữ bài đang sửa', async ({ page, baseURL }) => {
  test.slow();
  const plan = await activePlan(page, baseURL ?? '', 'Plan thiếu dữ liệu');
  await openInterval(page, plan);
  // Giả lập V01 hết hạn ở lượt xem trước đầu tiên.
  await page.route(
    '**/workouts/*/preview*',
    async (route) => {
      const response = await route.fetch();
      const detail = PlanDetailSchema.parse(await response.json());
      const v01 = detail.check.results.find(({ code }) => code === 'V01');
      if (v01) v01.status = 'fail';
      detail.check.approvable = false;
      await route.fulfill({ response, json: detail });
    },
    { times: 1 },
  );
  await page.getByLabel('Tên bài').fill('Tên đang sửa dở');
  await expect(page.getByRole('alert')).toContainText('V01');
  await page.getByRole('button', { name: 'Bổ sung dữ liệu lập plan' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Dữ liệu lập plan' })).toBeVisible();
  await page.getByRole('link', { name: /Sửa bài tập/ }).click();
  await expect(page.getByLabel('Tên bài')).toHaveValue('Tên đang sửa dở');
  await page.goBack();
  await ready(page);
  await expect(page).toHaveURL(/\/workouts\/[^/]+\/edit$/);
  await expect(page.getByLabel('Tên bài')).toHaveValue('Tên đang sửa dở');
  await page.getByRole('button', { name: 'Lưu thay đổi', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/plans/${plan.id}$`));
});

test('danh sách và sheet tạo plan qua axe tối, vừa 375 px', async ({ page, baseURL }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  const plan = await activePlan(page, baseURL ?? '', 'Plan kiểm tra giao diện');
  await page.goto('/plans');
  await expect(
    page.getByRole('main').getByRole('link', { name: new RegExp(plan.request.name) }),
  ).toBeVisible();
  await axeAndTouch(page, 'Tạo plan mới');
  await expectNarrowLayout(page);
  const sheet = await openNewPlan(page);
  await expect(sheet).toHaveCSS('opacity', '1');
  await expectNoSeriousA11yViolations(page);
  await expectNarrowLayout(page, sheet);
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  await expect(page.getByRole('button', { name: 'Tạo plan mới', exact: true })).toBeFocused();
});

test('chi tiết plan và bài tập qua axe tối, đóng bài trả focus về dòng mở', async ({
  page,
  baseURL,
}) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  const plan = await activePlan(page, baseURL ?? '', 'Plan có lịch tập');
  const { trigger, title } = await intervalTrigger(page, plan);
  await expect(trigger).toBeVisible();
  await expectNoSeriousA11yViolations(page);
  await expectNarrowLayout(page);
  await trigger.press('Enter');
  const sheet = page.getByRole('dialog', { name: title, exact: true });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole('link', { name: /^Sửa bài / })).toBeVisible();
  await expectNoSeriousA11yViolations(page);
  await expectNarrowLayout(page, sheet);
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  await expect(trigger).toBeFocused();
});

test('thẻ plan dùng một lần tải trên web, xoá khi đăng xuất và bỏ phản hồi về muộn', async ({
  page,
  baseURL,
}, testInfo) => {
  const origin = baseURL ?? '';
  const { plan, headers } = await seedPlans(page, origin, 'Plan của phiên trước');
  const desktop = testInfo.project.name === 'desktop';
  const list = '/api/plans';
  const settings = page.getByRole('link', { name: 'Cài đặt', exact: true });
  const sidebar = page.getByRole('link', { name: /Plan đang chạy.*Plan của phiên trước/ });
  let requests = 0;
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === list && request.method() === 'GET') requests++;
  });
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'Hôm nay' })).toBeVisible();
  if (desktop) {
    await expect(sidebar).toHaveAttribute('href', `/plans/${plan.id}`);
    await expect(sidebar).toContainText(/\d+ tuần/);
    const [year, month, day] = plan.plan.race.date.split('-');
    await expect(sidebar).toContainText(`${day}/${month}/${year}`);
    await sidebar.click();
    await expect(page.getByRole('heading', { level: 1, name: plan.request.name })).toBeVisible();
  } else {
    await expect(sidebar).toHaveCount(0);
  }
  await settings.click();
  const logOut = page.getByRole('button', { name: 'Đăng xuất', exact: true });
  const login = page.getByRole('button', { name: 'Đăng nhập bằng passkey' });
  // Danh sách tải xong đẩy nút xuống; bấm sớm thì cú bấm rơi ra ngoài nút.
  const loading = page.getByRole('main').getByText('Đang tải…');
  await expect(logOut).toBeVisible();
  await expect(loading).toHaveCount(0);
  expect(requests).toBe(desktop ? 1 : 0);
  if (!desktop) {
    await logOut.click();
    await expect(login).toBeVisible();
    expect(requests).toBe(0);
    return;
  }

  let holdIsReady!: () => void;
  const ready = new Promise<void>((resolve) => {
    holdIsReady = resolve;
  });
  let release!: () => void;
  const delayed = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(
    `**${list}`,
    async (route) => {
      const response = await route.fetch({ headers: { ...route.request().headers(), ...headers } });
      expect(response.status()).toBe(200);
      holdIsReady();
      await delayed;
      await route.fulfill({ response }).catch(() => {
        // App có thể huỷ GET đang chờ khi đăng xuất.
      });
    },
    { times: 1 },
  );
  try {
    await page.reload();
    await ready;
    await expect(sidebar).toHaveCount(0);
    await expect(logOut).toBeVisible();
    await expect(loading).toHaveCount(0);
    await logOut.click();
    await expect(login).toBeVisible();
    release();
    await expect(sidebar).toHaveCount(0);
    await expect(login).toBeVisible();
    expect(requests).toBe(2);
  } finally {
    release();
  }
});

test('kích hoạt kiểm revision, tải lại sau xung đột và xác minh khi mất phản hồi', async ({
  page,
  baseURL,
}) => {
  const origin = baseURL ?? '';
  const { plan, headers, attempt } = await seedPlans(page, origin, 'Plan trước khi xung đột');
  const candidate = await saveDraft(page, origin, headers, attempt, 'Plan cần kích hoạt');
  const concurrent = await saveDraft(page, origin, headers, attempt, 'Plan từ phiên khác');
  await page.goto(`/plans/${candidate.id}/check`);
  const activate = page.getByRole('button', { name: 'Kích hoạt plan', exact: true });
  const confirmation = page.getByRole('alertdialog', { name: 'Thay plan đang áp dụng?' });
  const confirm = confirmation.getByRole('button', { name: 'Thay plan', exact: true });
  await activate.click();
  await expect(confirmation.getByText(new RegExp(plan.request.name))).toBeVisible();

  const replacement = await page.request.post(`/api/plans/${concurrent.id}/activate`, {
    headers: { ...headers, 'If-Match': `"${concurrent.revision}"` },
    data: { expectedActive: { id: plan.id, revision: plan.revision } },
  });
  expect(replacement.status()).toBe(200);
  const newActive = PlanDetailSchema.parse(await replacement.json());
  const activationPath = `/api/plans/${candidate.id}/activate`;
  const sent: { revision: string | undefined; body: unknown }[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname !== activationPath) return;
    sent.push({ revision: request.headers()['if-match'], body: request.postDataJSON() as unknown });
  });
  const conflict = page.waitForResponse(
    (response) => new URL(response.url()).pathname === activationPath,
  );
  await confirm.click();
  expect((await conflict).status()).toBe(409);
  await expect(page.getByRole('alert')).toContainText('Trạng thái plan đã đổi.');
  await page.getByRole('button', { name: 'Tải lại plan', exact: true }).click();
  await activate.click();
  await expect(confirmation.getByText(new RegExp(concurrent.request.name))).toBeVisible();

  await page.route(
    `**${activationPath}`,
    async (route) => {
      const response = await route.fetch({ headers: { ...route.request().headers(), ...headers } });
      expect(response.status()).toBe(200);
      await route.abort();
    },
    { times: 1 },
  );
  await confirm.click();
  await expect(page).toHaveURL(`/plans/${candidate.id}`);
  await expect(page.getByText('Đang áp dụng', { exact: true })).toBeVisible();
  expect(sent).toEqual([
    {
      revision: `"${candidate.revision}"`,
      body: { expectedActive: { id: plan.id, revision: plan.revision } },
    },
    {
      revision: `"${candidate.revision}"`,
      body: { expectedActive: { id: newActive.id, revision: newActive.revision } },
    },
  ]);
});

test.describe('tương tác trên bản build', () => {
  test.use({ serviceWorkers: 'block' });

  test('CSP cho phép lịch, chọn giờ và chọn thời lượng trong wizard', async ({ page }) => {
    await prepare(page, PREVIEW_URL, 66);
    const violations: string[] = [];
    await page.exposeFunction('reportWizardCspViolation', (violation: string) => {
      violations.push(violation);
    });
    await page.addInitScript(() => {
      const report = Reflect.get(window, 'reportWizardCspViolation') as (detail: string) => void;
      document.addEventListener('securitypolicyviolation', ({ violatedDirective }) =>
        report(violatedDirective),
      );
    });
    const response = await page.goto(`${PREVIEW_URL}/plans/new`);
    expect(response?.headers()['content-security-policy']).toContain("style-src 'self'");
    await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
    await page.getByLabel('Tên plan').fill('Plan CSP');
    await page.getByRole('button', { name: /^Ngày race/ }).click();
    await expect(page.getByRole('grid')).toBeVisible();
    await expectNoSeriousA11yViolations(page);
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: /^Giờ xuất phát/ }).click();
    const time = page.getByRole('dialog', { name: 'Giờ xuất phát' });
    await expect(time.getByRole('button', { name: 'Chọn 05:30' })).toBeInViewport({ ratio: 1 });
    await expect(time).toHaveCSS('opacity', '1');
    await expectNoSeriousA11yViolations(page);
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
    await page.getByRole('button', { name: /^Thứ Ba 100 phút/ }).click();
    await expect(page.getByRole('spinbutton', { name: 'Thời lượng (phút)' })).toHaveValue('100');
    await expect(page.locator('style')).toHaveCount(0);
    expect(violations).toEqual([]);
  });

  test('CSP cho phép ConfirmDialog và sheet sửa bước, không chèn thẻ style', async ({ page }) => {
    const violations: string[] = [];
    await page.exposeFunction('reportPlanCspViolation', (violation: string) => {
      violations.push(violation);
    });
    await page.addInitScript(() => {
      const report = Reflect.get(window, 'reportPlanCspViolation') as (violation: string) => void;
      document.addEventListener('securitypolicyviolation', (event) => {
        report(`${event.violatedDirective} ${event.blockedURI}`);
      });
    });
    page.on('console', (message) => {
      if (/content.security.policy/i.test(message.text())) violations.push(message.text());
    });
    await page.emulateMedia({ colorScheme: 'dark' });
    const { plan, headers, attempt } = await seedPlans(page, PREVIEW_URL, 'Plan đang chạy CSP');
    const draft = await saveDraft(page, PREVIEW_URL, headers, attempt, 'Plan nháp CSP');
    const response = await page.goto(`${PREVIEW_URL}/plans/${draft.id}/check`);
    expect(response?.headers()['content-security-policy']).toMatch(/style-src 'self';/);
    await page.getByRole('button', { name: 'Kích hoạt plan', exact: true }).click();
    const confirmation = page.getByRole('alertdialog', { name: 'Thay plan đang áp dụng?' });
    await expect(confirmation).toBeVisible();
    await expect(page.locator('style')).toHaveCount(0);
    await expectNoSeriousA11yViolations(page);
    await expectNarrowLayout(page, confirmation);
    await confirmation.getByRole('button', { name: 'Huỷ', exact: true }).click();
    await expect(confirmation).toBeHidden();
    await openInterval(page, plan, PREVIEW_URL);
    await page
      .getByRole('button', { name: /^Sửa bước Chạy / })
      .first()
      .click();
    const sheet = page.getByRole('dialog', { name: 'Sửa bước', exact: true });
    await expect(sheet.getByRole('button', { name: 'Lưu bước', exact: true })).toBeVisible();
    await expect(page.locator('style')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
    expect(violations).toEqual([]);
  });
});

test('chi tiết bài cho biết đã gửi, chưa tới lượt, và gửi lại được khi lỗi', async ({
  page,
  baseURL,
}) => {
  test.slow();
  const plan = await activePlan(page, baseURL ?? '', 'Plan gửi bài');
  const runs = plan.plan.weeks.flatMap(({ workouts }, week) =>
    workouts.filter(({ date }) => date >= plan.today).map(({ date }) => ({ date, week: week + 1 })),
  );
  // intervals.icu giả nhận mọi bài. Lượt gửi chạy sau phản hồi kích hoạt.
  await expect
    .poll(async () => {
      const response = await page.request.get('/api/sync/workouts');
      const { items } = WorkoutPushOverviewSchema.parse(await response.json());
      return [items[0]?.status, items.at(-1)?.status];
    })
    .toEqual(['sent', 'pending']);

  async function open({ date, week }: { date: string; week: number }) {
    await page.goto(`/plans/${plan.id}`);
    await openWeek(page, week);
    await page
      .getByRole('button')
      .filter({ has: page.locator(`time[datetime="${date}"]`) })
      .click();
    return page.getByRole('dialog').getByRole('region', { name: 'Gửi lên intervals.icu' });
  }
  await expect((await open(runs[0]!)).getByText('Đã gửi lên intervals.icu')).toBeVisible();
  await expectNoSeriousA11yViolations(page);
  await expect((await open(runs.at(-1)!)).getByText('Chưa tới lượt gửi')).toBeVisible();

  const overview = WorkoutPushOverviewSchema.parse(
    await (await page.request.get('/api/sync/workouts')).json(),
  );
  const failed = overview.items.map((item) => ({
    ...item,
    status: 'error',
    error: 'unauthorized',
  }));
  await page.route('**/api/sync/workouts', (route) =>
    route.fulfill({ json: { ...overview, items: failed } }),
  );
  const push = await open(runs[0]!);
  await expect(push.getByText(/Cần kết nối lại/)).toBeVisible();
  await axeAndTouch(page, 'Gửi lại');
  await expectNarrowLayout(page, page.getByRole('dialog'));
  await push.getByRole('button', { name: 'Gửi lại', exact: true }).click();
  await expect(push.getByText('Đã gửi lên intervals.icu')).toBeVisible();
});

test('đổi lịch tuần: dời bài sang ngày ngoài lịch tập, có cảnh báo (T78)', async ({
  page,
  baseURL,
}) => {
  test.slow();
  const plan = await activePlan(page, baseURL ?? '', 'Plan ngoài lịch');
  await page.goto(`/plans/${plan.id}`);
  await openWeek(page, 2);
  await page.getByRole('link', { name: 'Đổi lịch tuần 2', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Đổi lịch tuần' })).toBeVisible();
  const offDays = page.getByRole('listitem').filter({ hasText: 'Ngoài lịch tập' });
  await expect(offDays.first()).toBeVisible();
  const status = page.getByRole('status').filter({ hasText: /thay đổi|đổi ngày|kiểm tra/ });
  const undo = page.getByRole('button', { name: 'Hoàn tác', exact: true });
  const pick = page.getByRole('button', { name: /^Dời (?!.*(lên ngày trước|xuống ngày sau)$)/ });
  await expect(pick.first()).toBeVisible();
  // Thử từng bài cho tới khi dời sang một ngày ngoài lịch tập mà không vi phạm quy tắc Chặn.
  let saved = false;
  for (let i = 0; i < (await pick.count()) && !saved; i++) {
    await pick.nth(i).click();
    const targets = offDays.getByRole('button', { name: /^Chuyển vào/ });
    for (let j = 0; j < (await targets.count()) && !saved; j++) {
      await targets.nth(j).click();
      await expect(status.or(page.getByRole('alert'))).toContainText(/bài đổi ngày|Chưa lưu được/);
      if (/bài đổi ngày/.test((await status.textContent()) ?? '')) saved = true;
      else {
        await undo.click();
        await pick.nth(i).click();
      }
    }
    if (!saved && (await page.getByRole('button', { name: /^Huỷ dời/ }).count()))
      await page.getByRole('button', { name: /^Huỷ dời/ }).click();
  }
  expect(saved).toBe(true);
  await expect(page.getByText(/không nằm trong lịch tập của bạn/)).toBeVisible();
  await expectNoSeriousA11yViolations(page);
  await page.getByRole('button', { name: 'Lưu và cập nhật đồng hồ', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/plans/${plan.id}$`));
});

test('đổi lịch tuần: dời bài, hoàn tác, đánh dấu ngày bận và lưu (T19)', async ({
  page,
  baseURL,
}) => {
  test.slow();
  const plan = await activePlan(page, baseURL ?? '', 'Plan đổi lịch');
  await page.goto(`/plans/${plan.id}`);
  await openWeek(page, 2);
  await page.getByRole('link', { name: 'Đổi lịch tuần 2', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Đổi lịch tuần' })).toBeVisible();
  const status = page.getByRole('status').filter({ hasText: /thay đổi|đổi ngày|kiểm tra/ });
  await expect(status).toHaveText('Chưa có thay đổi');
  const save = page.getByRole('button', { name: 'Lưu và cập nhật đồng hồ', exact: true });
  await expect(save).toBeDisabled();
  const undo = page.getByRole('button', { name: 'Hoàn tác', exact: true }).first();
  await expect(undo).toBeDisabled();

  const busy = page.getByRole('checkbox', { name: /bận$/ });
  const days = await busy.count();
  expect(days).toBeGreaterThan(0);
  await expectNoSeriousA11yViolations(page);

  // Plan sinh theo ngày thật: thử lần lượt các nút dời tới khi gặp một lần dời hợp lệ.
  const moves = page.getByRole('button', { name: /^Dời .+ (lên ngày trước|xuống ngày sau)$/ });
  let moved = false;
  for (let i = 0; i < (await moves.count()) && !moved; i++) {
    const button = moves.nth(i);
    if (await button.isDisabled()) continue;
    await button.click();
    await expect(undo).toBeEnabled();
    await expect(status.or(page.getByRole('alert'))).toContainText(
      /bài đổi ngày|Chưa lưu được|Ngày/,
    );
    if (/bài đổi ngày/.test((await status.textContent()) ?? '')) moved = true;
    else {
      await undo.click();
      await expect(status).toHaveText('Chưa có thay đổi');
    }
  }
  expect(moved).toBe(true);
  await expect(save).toBeEnabled();
  await undo.click();
  await expect(status).toHaveText('Chưa có thay đổi');
  await expect(save).toBeDisabled();
  await page.goBack();
  await page.goForward();
  await expect(page.getByRole('heading', { level: 1, name: 'Đổi lịch tuần' })).toBeVisible();

  // Dời bằng "Dời" rồi chọn ngày đích.
  const pick = page.getByRole('button', { name: /^Dời (?!.*(lên ngày trước|xuống ngày sau)$)/ });
  // Sau goBack/goForward danh sách nạp lại: chờ nút hiện ra rồi mới đếm.
  await expect(pick.first()).toBeVisible();
  await expect(status).toHaveText('Chưa có thay đổi');
  let saved = false;
  for (let i = 0; i < (await pick.count()) && !saved; i++) {
    await pick.nth(i).click();
    const targets = page.getByRole('button', { name: /^(Chuyển vào|Đổi chỗ với bài)/ });
    if ((await targets.count()) === 0) {
      await page.getByRole('button', { name: /^Huỷ dời/ }).click();
      continue;
    }
    for (let j = 0; j < (await targets.count()); j++) {
      await targets.nth(j).click();
      await expect(status.or(page.getByRole('alert'))).toContainText(/bài đổi ngày|Chưa lưu được/);
      if (/bài đổi ngày/.test((await status.textContent()) ?? '')) {
        saved = true;
        break;
      }
      await undo.click();
      await pick.nth(i).click();
    }
    if (!saved && (await page.getByRole('button', { name: /^Huỷ dời/ }).count()))
      await page.getByRole('button', { name: /^Huỷ dời/ }).click();
  }
  expect(saved).toBe(true);
  // Ngày bận vẫn có bài: app cảnh báo nhưng không chặn lưu.
  const withWorkout = page
    .getByRole('listitem')
    .filter({
      has: page.getByRole('button', { name: /^Dời (?!.*(lên ngày trước|xuống ngày sau)$)/ }),
    })
    .first();
  await withWorkout.getByRole('checkbox', { name: /bận$/ }).check();
  await expect(page.getByText(/đang bận nhưng vẫn có bài/)).toBeVisible();
  await expect(save).toBeEnabled();
  await expectNoSeriousA11yViolations(page);
  expect((await save.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  await save.click();
  await expect(page).toHaveURL(new RegExp(`/plans/${plan.id}$`));
  const reread = PlanDetailSchema.parse(
    await (await page.request.get(`/api/plans/${plan.id}`)).json(),
  );
  expect(reread.revision).not.toBe(plan.revision);
  expect(reread.workouts.map(({ id }) => id).sort()).toEqual(
    plan.workouts.map(({ id }) => id).sort(),
  );
});
