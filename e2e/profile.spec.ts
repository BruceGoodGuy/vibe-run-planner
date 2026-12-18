import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import {
  LocalDateSchema,
  ProfileAttemptIdSchema,
  ProfilePatchSchema,
  ProfilePlanDataSchema,
  type ProfilePlanData,
  type ProfileRequiredItem,
} from '../packages/contracts/src/index';
import { signInForTest } from './helpers/auth';
import { pickRaceDate } from './helpers/race-date';

const DATA_API = '/api/profile/plan-data';
const PATCH_API = '/api/profile';
const DRAFT_API = '/api/plan-check/draft';
const DATA_PAGE = '/plans/data';
const when = '2026-12-17T00:00:00.000Z';

type Scenario = {
  decision: ProfilePlanData['decision'];
  status?: Partial<Record<ProfileRequiredItem['code'], ProfileRequiredItem['status']>>;
  saved?: ProfilePlanData['saved'];
  planMode?: ProfilePlanData['planMode'];
};

function fixture(base: ProfilePlanData, scenario: Scenario) {
  const easy = scenario.decision === 'easy_only';
  return ProfilePlanDataSchema.parse({
    ...base,
    saved: scenario.saved ?? base.saved,
    decision: scenario.decision,
    ...(scenario.planMode && {
      planMode: scenario.planMode,
      waived: scenario.planMode === 'basic' ? ['heart_rate', 'resting_hr', 'gym'] : [],
    }),
    requiredItems: base.requiredItems.map((item) => ({
      ...item,
      status: scenario.status?.[item.code] ?? 'ok',
    })),
    advisory: easy ? 'CONSULT_DOCTOR' : null,
    easyIntensity: easy ? { method: 'rpe', min: 2, max: 3 } : null,
  });
}

async function mockReadiness(
  { page, sessionId }: { page: Page; sessionId: string },
  scenario: Scenario,
) {
  const attempts: string[] = [];
  let base: ProfilePlanData | undefined;
  await page.route(
    (url) => url.pathname === DATA_API,
    async (route) => {
      attempts.push(attemptOf(route.request().url()));
      const real = await route.fetch({
        headers: { ...route.request().headers(), cookie: `__Host-session=${sessionId}` },
      });
      expect(real.status()).toBe(200);
      base = ProfilePlanDataSchema.parse(await real.json());
      await route.fulfill({ json: fixture(base, scenario) });
    },
  );
  return {
    attempts,
    response(scenario: Scenario) {
      if (!base) throw new Error('Chưa có phản hồi hồ sơ để dựng dữ liệu test');
      return fixture(base, scenario);
    },
  };
}

const savedForms: ProfilePlanData['saved'] = {
  race: {
    date: LocalDateSchema.parse('2027-01-06'),
    distanceM: 21097.5,
    startTime: '05:30',
    elevationGainM: 42,
    confirmedOn: LocalDateSchema.parse('2026-12-06'),
  },
  availability: {
    days: [{ weekday: 2, maxMinutes: 75 }],
    longRunWeekday: 2,
    confirmedOn: LocalDateSchema.parse('2026-12-06'),
  },
  gym: {
    legWeekdays: [3],
    upperWeekdays: [2],
    source: 'penn',
    confirmedOn: LocalDateSchema.parse('2026-12-06'),
  },
  parQ: {
    version: '2023',
    answers: [true, false, false, false, false, false, false],
    confirmedOn: LocalDateSchema.parse('2026-12-06'),
  },
};

function attemptOf(url: string) {
  return ProfileAttemptIdSchema.parse(new URL(url).searchParams.get('attemptId'));
}

function readinessRow(page: Page, heading: string) {
  return page.getByRole('listitem').filter({ has: page.getByText(heading, { exact: true }) });
}

async function editRow(page: Page, heading: string) {
  await readinessRow(page, heading).getByRole('button').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  return dialog;
}

async function dismiss(page: Page) {
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

async function expectNoAxeViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(
    violations.map(({ id, nodes }) => ({ id, targets: nodes.map(({ target }) => target) })),
  ).toEqual([]);
}

const profileTest = test.extend<{ sessionId: string }>({
  sessionId: async ({ page, context, baseURL }, use) => {
    const { sessionId } = await signInForTest(context, baseURL ?? '');
    await page.clock.setFixedTime(new Date(when));
    await use(sessionId);
  },
});

profileTest('điền sẵn hồ sơ đã lưu và chặn ngày race là hôm nay', async ({ page, sessionId }) => {
  await mockReadiness({ page, sessionId }, { decision: 'ready', saved: savedForms });
  await page.goto(DATA_PAGE);
  const race = readinessRow(page, 'Cự ly, ngày giờ và tổng leo dốc');
  await expect(race.getByText(/HM · 06\/01\/2027 · 05:30 · 42 m leo dốc/)).toBeVisible();
  await expect(readinessRow(page, 'HRV ban đêm').getByText('Không bắt buộc')).toBeVisible();
  const form = await editRow(page, 'Cự ly, ngày giờ và tổng leo dốc');
  await expect(form.getByLabel('Cự ly race (km)')).toHaveValue('21.0975');
  await expect(form.getByRole('button', { name: /Ngày race.*6\/1\/2027/ })).toBeVisible();
  await expect(form.getByRole('button', { name: /Giờ xuất phát.*05:30/ })).toBeVisible();
  await expect(form.getByLabel('Tổng leo dốc (m)')).toHaveValue('42');
  await form.getByRole('button', { name: /Ngày race/ }).click();
  const calendar = page.getByRole('grid');
  await expect(calendar.getByRole('gridcell', { selected: true })).toHaveText('6');
  await page.locator('.rp-calendar-nav').getByRole('button').first().click();
  await expect(calendar.getByRole('button', { name: /17.*12.*2026/ })).toBeDisabled();
  await calendar.getByRole('button', { name: /18.*12.*2026/ }).click();
  if ((page.viewportSize()?.width ?? 0) < 900) {
    await page.getByRole('button', { name: 'Chọn 18/12/2026', exact: true }).click();
  }
  await expect(form.getByRole('button', { name: /Ngày race.*18\/12\/2026/ })).toBeVisible();
  await dismiss(page);

  const schedule = await editRow(page, 'Ngày chạy được, thời gian tối đa');
  await expect(schedule.getByRole('button', { name: 'Thứ Ba 75 phút' })).toBeVisible();
  await expect(schedule.getByLabel('Ngày chạy dài')).toHaveValue('2');
  await dismiss(page);
  const gym = await editRow(page, 'Lịch gym');
  await expect(gym.getByRole('group', { name: 'Tập chân' }).getByLabel('Thứ Tư')).toBeChecked();
  await expect(
    gym.getByRole('group', { name: 'Tập thân trên' }).getByLabel('Thứ Ba'),
  ).toBeChecked();
  await dismiss(page);
  const parQ = await editRow(page, 'Bảng câu hỏi sức khoẻ PAR-Q+');
  await expect(parQ.getByRole('combobox').first()).toHaveValue('yes');
  await expect(parQ.getByRole('combobox').last()).toHaveValue('no');
});

profileTest('race không có tổng leo dốc hiện mô tả nhanh (T60)', async ({ page, sessionId }) => {
  const race = { ...savedForms.race!, elevationGainM: undefined };
  await mockReadiness(
    { page, sessionId },
    { decision: 'ready', saved: { ...savedForms, race: { ...race, course: 'hilly' } } },
  );
  await page.goto(DATA_PAGE);
  const row = readinessRow(page, 'Cự ly, ngày giờ và tổng leo dốc');
  await expect(row.getByText(/HM · 06\/01\/2027 · 05:30 · Có dốc/)).toBeVisible();
  const form = await editRow(page, 'Cự ly, ngày giờ và tổng leo dốc');
  await expect(form.getByLabel('Tổng leo dốc (m)')).toHaveValue('');
  await expect(form.getByRole('radio', { name: 'Có dốc' })).toBeChecked();
  await expectNoAxeViolations(page);
});

profileTest('hồ sơ có ngày race đã qua thì báo lỗi và không lưu', async ({ page, sessionId }) => {
  await mockReadiness(
    { page, sessionId },
    {
      decision: 'blocked',
      status: { race: 'expired' },
      saved: {
        ...savedForms,
        race: { ...savedForms.race!, date: LocalDateSchema.parse('2026-12-17') },
      },
    },
  );
  const writes: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'PATCH') writes.push(request.url());
  });
  await page.goto(DATA_PAGE);
  const form = await editRow(page, 'Cự ly, ngày giờ và tổng leo dốc');
  await form.getByRole('button', { name: 'Lưu xác nhận' }).click();
  await expect(form.getByRole('alert')).toHaveText('Ngày race phải sau hôm nay.');
  expect(writes).toEqual([]);
});

profileTest(
  'thiết lập hiện tình trạng đồng bộ, cách bổ sung nhiệt và dẫn tới dữ liệu lập plan',
  async ({ page, sessionId }) => {
    await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
    await mockReadiness({ page, sessionId }, { decision: 'blocked', status: { pain: 'missing' } });
    let synced = false;
    await page.route(
      (url) => url.pathname === '/api/sync/status',
      (route) =>
        route.fulfill({
          json: { source: 'intervals_icu', lastSyncedAt: synced ? when : null, lastError: null },
        }),
    );
    await page.goto('/onboarding');
    await expect(page.getByRole('heading', { name: 'Thiết lập Run Planner' })).toBeVisible();
    await expect(page.getByRole('status')).toHaveText('Chưa có lần đồng bộ thành công.');
    await expect(page.getByText(/Tra nhiệt độ trung bình/)).toBeVisible();
    synced = true;
    await page.getByRole('button', { name: 'Kiểm tra đồng bộ' }).click();
    await expect(page.getByRole('status')).toContainText(/Đồng bộ lần cuối: .*07:00/);
    await expectNoAxeViolations(page);
    await page.getByRole('button', { name: 'Dữ liệu lập plan' }).click();
    await expect(page.getByRole('heading', { name: 'Dữ liệu lập plan', level: 1 })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Tình trạng dữ liệu' })).toBeVisible();
    await expectNoAxeViolations(page);
  },
);

profileTest(
  'thiếu một mục bắt buộc thì nút ghi tên mục và đưa tới mục đó',
  async ({ page, sessionId }) => {
    await mockReadiness({ page, sessionId }, { decision: 'blocked', status: { pain: 'missing' } });
    await page.goto(DATA_PAGE);
    const action = page.getByRole('button', { name: 'Bổ sung: Đau hiện tại' });
    await expect(action).toBeEnabled();
    await expect(action).toHaveAccessibleDescription(/Đau hiện tại/);
    await action.click();
    await expect(
      page.getByRole('region', { name: 'Đau hiện tại' }).locator(':focus'),
    ).toBeAttached();
    await expect(
      page.getByRole('region', { name: 'Đau hiện tại' }).getByText('Thiếu', { exact: true }),
    ).toBeVisible();
    await expect(page.getByRole('progressbar', { name: 'Mục bắt buộc đã đủ' })).toHaveAttribute(
      'value',
      '11',
    );
    await expect(page.getByText('11 trên 12 mục bắt buộc đã đủ')).toBeVisible();
    await expectNoAxeViolations(page);
  },
);

profileTest(
  'mục quá hạn cập nhật sau khi lưu và dùng cùng mã lượt để lập nháp',
  async ({ page, sessionId }) => {
    const api = await mockReadiness(
      { page, sessionId },
      { decision: 'blocked', status: { pain: 'expired' } },
    );
    await page.route(
      (url) => url.pathname === PATCH_API,
      async (route) => {
        expect(route.request().method()).toBe('PATCH');
        expect(attemptOf(route.request().url())).toBe(api.attempts.at(-1));
        expect(ProfilePatchSchema.parse(route.request().postDataJSON())).toEqual({
          pain: { locations: { 'Gối trái': 3 } },
        });
        await route.fulfill({
          json: api.response({ decision: 'benchmark_pending', status: { benchmark: 'expired' } }),
        });
      },
    );
    await page.goto(DATA_PAGE);
    const pain = page.getByRole('region', { name: 'Đau hiện tại' });
    await expect(pain.getByText('Cần cập nhật', { exact: true })).toBeVisible();
    const form = page.getByRole('region', { name: 'Đau hiện tại' });
    await form.getByRole('button', { name: 'Thêm vị trí đau' }).click();
    await form.getByLabel('Vị trí 1', { exact: true }).fill('Gối trái');
    await form.getByLabel('Mức đau (0–10) cho vị trí 1').fill('3');
    await form.getByRole('button', { name: 'Lưu xác nhận' }).click();
    await expect(pain.getByText('Đủ', { exact: true })).toBeVisible();
    await expect(pain.getByText(/mức đau từ 3\/10/)).toBeVisible();
    expect(new URL(page.url()).hash).toBe('');
    const action = page.getByRole('button', { name: 'Xếp buổi test' });
    await expect(action).toBeEnabled();
    // Chờ phản hồi, không chỉ request: ca dừng sớm làm route giả lập cookie báo lỗi.
    const nextDraft = page.waitForResponse(
      (response) => new URL(response.url()).pathname === DRAFT_API,
    );
    await action.click();
    expect(attemptOf((await nextDraft).url())).toBe(api.attempts.at(-1));
  },
);

profileTest(
  'PAR-Q+ có câu Có chỉ mở phương án chạy nhẹ và khuyên hỏi bác sĩ',
  async ({ page, sessionId }) => {
    await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
    const api = await mockReadiness(
      { page, sessionId },
      { decision: 'blocked', status: { par_q: 'missing' } },
    );
    let failOnce = true;
    await page.route(
      (url) => url.pathname === PATCH_API,
      async (route) => {
        expect(attemptOf(route.request().url())).toBe(api.attempts.at(-1));
        expect(ProfilePatchSchema.parse(route.request().postDataJSON())).toEqual({
          parQ: { version: '2023', answers: [true, false, false, false, false, false, false] },
        });
        if (failOnce) {
          failOnce = false;
          await route.fulfill({ status: 503 });
          return;
        }
        await route.fulfill({
          json: api.response({
            decision: 'easy_only',
            status: { benchmark: 'missing', heart_rate: 'missing' },
          }),
        });
      },
    );
    await page.goto(DATA_PAGE);
    const row = readinessRow(page, 'Bảng câu hỏi sức khoẻ PAR-Q+');
    const sheet = await editRow(page, 'Bảng câu hỏi sức khoẻ PAR-Q+');
    const answers = sheet.getByRole('combobox');
    await expect(answers).toHaveCount(7);
    for (let index = 0; index < 7; index += 1) {
      await answers.nth(index).selectOption(index === 0 ? 'yes' : 'no');
    }
    const save = sheet.getByRole('button', { name: 'Lưu xác nhận' });
    await save.click();
    await expect(sheet.getByText('Chưa thực hiện được yêu cầu. Hãy thử lại.')).toBeVisible();
    await expect(answers.first()).toHaveValue('yes');
    await expectNoAxeViolations(page);
    await save.click();
    await expect(sheet).toBeHidden();
    await expect(row.getByText('Đủ', { exact: true })).toBeVisible();
    await expect(page.getByText(/Hãy hỏi bác sĩ trước khi tập/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Lập plan chạy nhẹ' })).toBeEnabled();
    await expect(page.getByRole('button', { name: 'Xếp buổi test' })).toHaveCount(0);
    await expectNoAxeViolations(page);
  },
);

profileTest(
  'lưu xác nhận đau qua API thật, giữ qua tải lại, hỏi lại khi lượt kết thúc',
  async ({ page, sessionId }) => {
    expect(sessionId).toBeTruthy();
    await page.goto(DATA_PAGE);
    const pain = page.getByRole('region', { name: 'Đau hiện tại' });
    await expect(pain.getByText('Thiếu', { exact: true })).toBeVisible();
    const patchResponse = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === PATCH_API && response.request().method() === 'PATCH',
    );
    await page
      .getByRole('region', { name: 'Đau hiện tại' })
      .getByRole('button', { name: 'Lưu xác nhận' })
      .click();
    expect((await patchResponse).status()).toBe(200);
    await expect(pain.getByText('Đủ', { exact: true })).toBeVisible();
    await page.getByRole('banner').getByRole('link', { name: 'Hôm nay', exact: true }).click();
    await page.getByRole('link', { name: 'Dữ liệu lập plan' }).click();
    // T71: cùng lượt lập plan thì giữ câu trả lời, kể cả khi app tải lại.
    await expect(pain.getByText('Đủ', { exact: true })).toBeVisible();
    await page.reload();
    await expect(pain.getByText('Đủ', { exact: true })).toBeVisible();
    // Lượt kết thúc (đã lưu plan, đăng xuất hoặc quá 24 giờ) thì hỏi lại.
    await page.evaluate(() => localStorage.removeItem('run-planner:plan-attempt'));
    await page.reload();
    await expect(pain.getByText('Cần cập nhật', { exact: true })).toBeVisible();
  },
);

profileTest('Crazy lưu race trước khi xem lại nháp và giữ mã lượt', async ({ page, sessionId }) => {
  const path = '/api/plans/crazy/preview';
  const api = await mockReadiness(
    { page, sessionId },
    { decision: 'ready', saved: { race: savedForms.race } },
  );
  let firstAttempt: string | undefined;
  let saved = false;
  await page.route(
    (url) => url.pathname === path,
    async (route) => {
      const attempt = attemptOf(route.request().url());
      if (firstAttempt) {
        expect(saved).toBe(true);
        expect(attempt).toBe(firstAttempt);
        expect(attempt).toBe(api.attempts.at(-1));
        await route.fallback();
        return;
      }
      firstAttempt = attempt;
      await route.fulfill({
        status: 409,
        json: {
          error: { code: 'plan_inputs_unavailable', message: 'Chưa đủ dữ liệu' },
          requiredItems: [
            {
              code: 'race',
              status: 'missing',
              source: null,
              observedAt: null,
              expiresAt: null,
              supplement: 'enter_race',
            },
          ],
        },
      });
    },
  );
  await page.route(
    (url) => url.pathname === PATCH_API,
    async (route) => {
      expect(attemptOf(route.request().url())).toBe(firstAttempt);
      expect(ProfilePatchSchema.parse(route.request().postDataJSON()).race).toEqual({
        date: '2027-01-10',
        distanceM: 21097.5,
        startTime: '05:30',
        course: 'flat',
      });
      saved = true;
      await route.fulfill({
        json: api.response({
          decision: 'ready',
          saved: {
            race: { ...savedForms.race!, date: LocalDateSchema.parse('2027-01-10') },
          },
        }),
      });
    },
  );
  await page.goto('/plans/crazy/setup');
  await pickRaceDate(page, '2027-01-10');
  await page.getByRole('button', { name: 'Bổ sung dữ liệu lập plan' }).click();
  const race = await editRow(page, 'Cự ly, ngày giờ và tổng leo dốc');
  await expect(race.getByRole('button', { name: /Ngày race.*10\/1\/2027/ })).toBeVisible();
  await expect(race.getByRole('button', { name: /Giờ xuất phát.*Chọn giờ/ })).toBeVisible();
  await expect(race.getByLabel('Tổng leo dốc (m)')).toHaveValue('');
  await race.getByRole('button', { name: /Giờ xuất phát/ }).click();
  const time = page.getByRole('dialog', { name: 'Giờ xuất phát' });
  await time.getByRole('button', { name: 'Nhập bằng bàn phím' }).click();
  await time.getByLabel('Giờ (giờ và phút)').fill('05:30');
  await time.getByRole('button', { name: 'Chọn 05:30' }).click();
  // T60: bỏ trống tổng leo dốc, chỉ chọn mô tả nhanh.
  await expect(race.getByText('Không bắt buộc. Xem mục Elevation gain')).toBeVisible();
  await expect(race.getByRole('radio', { name: 'Không rõ' })).toBeChecked();
  await race.getByRole('radio', { name: 'Đường phẳng' }).check();
  await race.getByRole('button', { name: 'Lưu xác nhận' }).click();
  const preview = page.waitForResponse((response) => new URL(response.url()).pathname === path);
  await page.getByRole('button', { name: 'Lập plan', exact: true }).click();
  expect((await preview).status()).toBe(200);
});

profileTest(
  'chế độ Cơ bản: miễn nhịp tim, tự khai lịch sử và kết quả gần đây (T59)',
  async ({ page, sessionId }) => {
    expect(sessionId).not.toBe('');
    await page.goto(DATA_PAGE);
    const mode = page.getByRole('group', { name: 'Chế độ lập plan' });
    await mode.getByRole('radio', { name: 'Cơ bản' }).check();
    await expect(mode.getByRole('radio', { name: 'Cơ bản' })).toBeChecked();
    for (const heading of ['HRmax đo được hoặc LTHR', 'Nhịp tim nghỉ', 'Lịch gym']) {
      await expect(
        readinessRow(page, heading).getByText('Không cần', { exact: true }),
      ).toBeVisible();
    }

    let dialog = await editRow(page, 'Km mỗi tuần, 12 tuần');
    await expect(dialog.getByRole('heading', { name: 'Lịch sử chạy 4 tuần' })).toBeVisible();
    await dialog.getByLabel('Km mỗi tuần').fill('20');
    await dialog.getByLabel('Số buổi chạy mỗi tuần').fill('3');
    await dialog.getByLabel('Buổi dài nhất (km)').fill('10');
    await dialog.getByRole('button', { name: 'Lưu xác nhận' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(
      readinessRow(page, 'Km mỗi tuần, 12 tuần').getByText('Đủ', { exact: true }),
    ).toBeVisible();

    dialog = await editRow(page, 'Mốc thành tích');
    await expect(dialog.getByRole('heading', { name: 'Kết quả chạy gần đây' })).toBeVisible();
    await dialog.getByLabel('Cự ly').selectOption('5000');
    await dialog.getByLabel('Phút').fill('28');
    await dialog.getByLabel('Ngày chạy').fill('2026-12-12');
    await dialog.getByLabel('Bạn đã chạy hết sức?').selectOption('yes');
    await dialog.getByLabel('Đường gần như phẳng?').selectOption('yes');
    await expectNoAxeViolations(page);
    await dialog.getByRole('button', { name: 'Lưu xác nhận' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(
      page.getByText(
        'Pace ước lượng từ kết quả bạn tự khai. Plan xếp buổi test xác nhận ở tuần 2.',
      ),
    ).toBeVisible();
    await expect(
      readinessRow(page, 'Mốc thành tích').getByText('Đủ', { exact: true }),
    ).toBeVisible();
    await expectNoAxeViolations(page);
  },
);

profileTest(
  'chế độ Cơ bản: kết quả tự khai quá 6 tuần thì nói rõ vì sao chưa dùng làm mốc (T68)',
  async ({ page, sessionId }) => {
    await mockReadiness(
      { page, sessionId },
      {
        decision: 'benchmark_pending',
        planMode: 'basic',
        status: { benchmark: 'expired' },
        saved: {
          ...savedForms,
          selfResult: {
            date: LocalDateSchema.parse('2026-01-18'),
            distanceM: 5000,
            timeS: 1285,
            allOut: true,
            flat: true,
            confirmedOn: LocalDateSchema.parse('2026-12-18'),
          },
        },
      },
    );
    await page.goto(DATA_PAGE);
    await expect(
      readinessRow(page, 'Mốc thành tích').getByText(
        /Kết quả 5K ngày 18\/01\/2026 chưa dùng làm mốc: đã quá 6 tuần/,
      ),
    ).toBeVisible();
    await expect(
      readinessRow(page, 'Nhiệt độ lúc xuất phát').getByText('Không bắt buộc', { exact: true }),
    ).toBeVisible();
    const dialog = await editRow(page, 'Mốc thành tích');
    await expect(dialog.getByLabel('Ngày chạy')).toHaveAttribute('min', /^\d{4}-\d{2}-\d{2}$/);
    await expectNoAxeViolations(page);
  },
);

profileTest(
  'xác nhận buổi hết sức bằng cách chọn trong danh sách buổi đã đồng bộ',
  async ({ page, sessionId, baseURL }) => {
    const origin = new URL(baseURL ?? '').origin;
    const seed = await page.request.post(`${origin}/api/__test__/test-5k`, {
      headers: { Cookie: `__Host-session=${sessionId}`, Origin: origin },
    });
    expect(seed.status()).toBe(200);
    const { activityId } = (await seed.json()) as { activityId: string };
    const api = await mockReadiness(
      { page, sessionId },
      { decision: 'benchmark_pending', planMode: 'advanced', status: { benchmark: 'missing' } },
    );
    let sent: unknown;
    await page.route(
      (url) => url.pathname === PATCH_API,
      async (route) => {
        sent = ProfilePatchSchema.parse(route.request().postDataJSON());
        await route.fulfill({ json: api.response({ decision: 'ready', planMode: 'advanced' }) });
      },
    );
    // Thêm một buổi đã chấm RPE 6/10: không được chọn (spec §2.2).
    await page.route(
      (url) => url.pathname === '/api/activities',
      async (route) => {
        const real = await route.fetch();
        const body = (await real.json()) as { items: Record<string, unknown>[] };
        const [first] = body.items;
        body.items.push({ ...first, id: 'easy-rpe-6', name: 'Chạy nhẹ RPE 6', rpe: 6 });
        await route.fulfill({ json: body });
      },
    );
    await page.goto(DATA_PAGE);
    await page.getByRole('button', { name: 'Xác nhận buổi hết sức' }).click();
    const dialog = page.getByRole('dialog');
    const group = dialog.getByRole('group', { name: 'Chọn buổi bạn đã chạy hết sức' });
    const run = group.getByRole('radio', { name: /Test 5K hết sức/ });
    await expect(run).toBeVisible();
    await expect(group.getByText(/HR max \d+/).first()).toBeVisible();
    await expect(page.getByLabel(/Mã buổi chạy/)).toHaveCount(0);
    const easy = group.getByRole('radio', { name: /Chạy nhẹ RPE 6/ });
    await expect(easy).toBeDisabled();
    await expect(easy).toHaveAccessibleDescription(/RPE 6\/10, dưới 9\/10/);
    expect(
      (await new AxeBuilder({ page }).include('[role="dialog"]').analyze()).violations.filter(
        (v) => v.impact === 'serious' || v.impact === 'critical',
      ),
    ).toEqual([]);
    await run.check();
    await dialog.getByRole('button', { name: 'Xác nhận buổi hết sức' }).click();
    await expect(dialog).toBeHidden();
    expect(sent).toEqual({ effortActivityId: activityId });
  },
);
