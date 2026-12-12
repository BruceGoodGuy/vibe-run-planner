import { expect, test, type Page } from '@playwright/test';
import {
  PLAN_IMPORT_DAYS,
  PLAN_IMPORT_MAX_BYTES,
  PlanDetailSchema,
  PlanImportV1Schema,
  PlanPreviewSchema,
  WorkoutEditorSchema,
  type PlanDetail,
} from '../packages/contracts/src/index';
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

async function enterImport(page: Page, baseURL: string) {
  const { headers } = await prepare(page, baseURL, 66);
  await page.goto('/plans/data');
  const attempt = await ready(page);
  await page.getByRole('button', { name: 'Tạo bản nháp', exact: true }).click();
  await page.getByRole('link', { name: 'Plan', exact: true }).click();
  await page.getByRole('link', { name: 'Import JSON', exact: true }).click();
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
  return PlanImportV1Schema.parse({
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
}

test('dán JSON lỗi, sửa, kiểm tra, xem lại nháp và kích hoạt import', async ({ page, baseURL }) => {
  test.slow();
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { readText: () => Promise.resolve('{') },
    });
  });
  const doc = await enterImport(page, baseURL ?? '');
  // Dồn 100 m từ một bài E sang chạy dài: km tuần giữ nguyên, chạy dài vượt 30% km tuần.
  for (const [kind, meters] of [
    ['long', 100],
    ['easy', -100],
  ] as const) {
    const step = doc.weeks[1]?.workouts.find((run) => run.kind === kind && run.steps.length === 1)
      ?.steps[0];
    if (!step || !('distance_m' in step)) throw new Error('Thiếu bài để dời km');
    step.distance_m += meters;
  }
  const warning = page
    .getByRole('region', { name: 'Cảnh báo', exact: true })
    .getByText(/^Tuần 2 · .*: chạy dài chiếm 30,\d% km tuần, nên tối đa 30%\.$/);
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
  await save.click();
  await expect(page).toHaveURL(/\/plans\/[a-f0-9-]{36}$/);
  await expect(page.getByRole('heading', { level: 1, name: doc.name })).toBeVisible();
  await expect(page.getByText('Plan nhập từ file không được cộng phần tiến bộ.')).toBeVisible();
  await page.getByRole('link', { name: 'Xem lại bản nháp' }).click();
  await expect(page).toHaveURL(/\/plans\/import\?draft=/);
  await expect(input).toHaveValue(JSON.stringify(doc, null, 2));
  await page.getByRole('link', { name: /Bản nháp/ }).click();
  await page.getByRole('link', { name: 'Kiểm tra plan', exact: true }).click();
  await expect(warning).toBeVisible();
  await expectNoSeriousA11yViolations(page);
  await page.getByRole('button', { name: 'Kích hoạt plan', exact: true }).click();
  await expect(page.getByText('Đang áp dụng', { exact: true })).toBeVisible();
  await page
    .getByRole('button', { name: 'Tuần 1', exact: true })
    .or(page.locator('summary').filter({ hasText: 'Tuần 1 ·' }))
    .filter({ visible: true })
    .click();
  await expect(
    page
      .getByText(/Bài nhập <thử>/)
      .filter({ visible: true })
      .first(),
  ).toBeVisible();
});

test('chọn file JSON, bỏ qua phản hồi cũ và tắt lưu khi có Chặn', async ({ page, baseURL }) => {
  test.slow();
  const doc = await enterImport(page, baseURL ?? '');
  const input = page.getByLabel('JSON plan');
  const check = page.getByRole('button', { name: 'Kiểm tra', exact: true });
  async function selectFile(buffer: Buffer) {
    const selected = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Chọn file .json', exact: true }).click();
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

async function activePlan(page: Page, baseURL: string, name: string) {
  const { headers } = await prepare(page, baseURL, 66);
  await page.goto('/plans/data');
  const attempt = await ready(page);
  const request = { kind: 'normal', name };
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
  const active = await page.request.post(`/api/plans/${draft.id}/activate`, {
    headers: { ...headers, 'If-Match': `"${draft.revision}"` },
    data: { expectedActive: null },
  });
  expect(active.status()).toBe(200);
  return PlanDetailSchema.parse(await active.json());
}

/** Mở tuần có bài biến tốc đầu tiên trong lịch rồi bấm Sửa bài. */
async function openInterval(page: Page, plan: PlanDetail) {
  const week = plan.plan.weeks.findIndex(({ workouts }) =>
    workouts.some(({ purpose }) => purpose === 'vo2max'),
  );
  const date = plan.plan.weeks[week]?.workouts.find(({ purpose }) => purpose === 'vo2max')?.date;
  if (!date) throw new Error('Plan thiếu bài biến tốc');
  await page.goto(`/plans/${plan.id}`);
  await page
    .getByRole('button', { name: `Tuần ${week + 1}`, exact: true })
    .or(page.locator('summary').filter({ hasText: `Tuần ${week + 1} ·` }))
    .filter({ visible: true })
    .click();
  await page
    .locator('summary')
    .filter({ hasText: 'Chạy biến tốc (I)' })
    .filter({ visible: true })
    .click();
  const [year, month, day] = date.split('-');
  await page
    .getByRole('link', { name: new RegExp(`^Sửa bài .+ ${day}/${month}/${year}$`) })
    .click();
  await expect(page.getByRole('heading', { level: 1, name: 'Sửa bài tập' })).toBeVisible();
}

test('sửa một bài của plan đang áp dụng, chỉ lưu được khi đạt quy tắc', async ({
  page,
  baseURL,
}) => {
  test.slow();
  const plan = await activePlan(page, baseURL ?? '', 'Plan sửa bài');
  await openInterval(page, plan);
  const save = page.getByRole('button', { name: 'Lưu bài tập', exact: true });
  const results = page.getByRole('region', { name: 'Kết quả sau khi sửa' });
  await expect(page.getByText('Chưa có thay đổi.')).toBeVisible();
  await expect(page.getByText(/Chưa hỗ trợ đồng bộ đồng hồ/)).toBeVisible();
  await expect(save).toBeDisabled();

  // Một đoạn I quá dài: nói rõ quy tắc nào chặn và không cho lưu.
  await page
    .getByRole('button', { name: /^Sửa bước Chạy / })
    .first()
    .click();
  const amount = page.getByLabel('Số lượng');
  await page.getByLabel('Đơn vị').selectOption('m');
  await amount.fill('9000');
  await expect(results.getByRole('alert')).toContainText('V14 · Khối lượng pace T và I mỗi buổi');
  await expect(save).toBeDisabled();
  await expectNoSeriousA11yViolations(page);

  await amount.fill('');
  await expect(page.getByText('Nhập số nguyên, tối đa 100.000 mét.')).toBeVisible();
  await expect(save).toBeDisabled();

  await amount.fill('400');
  await page.getByLabel('Tên bài').fill('Biến tốc nhẹ hơn');
  await expect(page.getByText('Có thể lưu.')).toBeVisible();
  await expect(results.getByText('15/15')).toBeVisible();
  await axeAndTouch(page, 'Lưu bài tập');
  await save.click();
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
  await expect(page.getByRole('button', { name: 'Lưu bài tập', exact: true })).toBeEnabled();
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
  await page.getByRole('button', { name: 'Lưu bài tập', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/plans/${plan.id}$`));
});
