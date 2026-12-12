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

const DATA_API = '/api/profile/plan-data';
const PATCH_API = '/api/profile';
const DRAFT_API = '/api/plan-check/draft';
const DATA_PAGE = '/plans/data';
const when = '2026-12-17T00:00:00.000Z';

type Scenario = {
  decision: ProfilePlanData['decision'];
  status?: Partial<Record<ProfileRequiredItem['code'], ProfileRequiredItem['status']>>;
  saved?: ProfilePlanData['saved'];
};

function fixture(base: ProfilePlanData, scenario: Scenario) {
  const easy = scenario.decision === 'easy_only';
  return ProfilePlanDataSchema.parse({
    ...base,
    saved: scenario.saved ?? base.saved,
    decision: scenario.decision,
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
  return page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: heading }) });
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

profileTest(
  'điền sẵn hồ sơ đã lưu và báo ngay khi ngày race là hôm nay',
  async ({ page, sessionId }) => {
    await mockReadiness({ page, sessionId }, { decision: 'ready', saved: savedForms });
    await page.goto(DATA_PAGE);
    const race = readinessRow(page, 'Cự ly, ngày giờ và tổng leo dốc');
    await expect(race.getByText(/HM · 06\/01\/2027 · 05:30 · 42 m leo dốc/)).toBeVisible();
    await expect(readinessRow(page, 'HRV ban đêm').getByText('Không bắt buộc')).toBeVisible();
    await race.getByText('Cập nhật cự ly, ngày giờ và tổng leo dốc').click();
    await expect(race.getByLabel('Cự ly race (km)')).toHaveValue('21.0975');
    await expect(race.getByLabel('Ngày race')).toHaveValue('2027-01-06');
    await expect(race.getByLabel('Giờ xuất phát')).toHaveValue('05:30');
    await expect(race.getByLabel('Tổng leo dốc (m)')).toHaveValue('42');
    await race.getByLabel('Ngày race').fill('2026-12-17');
    await expect(race.getByText('Ngày race phải sau hôm nay.')).toBeVisible();
    await expect(race.getByLabel('Ngày race')).toHaveAttribute('aria-invalid', 'true');
    await race.getByLabel('Ngày race').fill('2026-12-18');
    await expect(race.getByText('Ngày race phải sau hôm nay.')).toBeHidden();

    const schedule = readinessRow(page, 'Ngày chạy được, thời gian tối đa');
    await schedule.getByText('Cập nhật ngày chạy được, thời gian tối đa').click();
    await expect(schedule.getByLabel('Thứ Ba (phút)')).toHaveValue('75');
    await expect(schedule.getByLabel('Ngày chạy dài')).toHaveValue('2');
    const gym = readinessRow(page, 'Lịch gym');
    await gym.getByText('Cập nhật lịch gym').click();
    await expect(gym.getByRole('group', { name: 'Tập chân' }).getByLabel('Thứ Tư')).toBeChecked();
    await expect(
      gym.getByRole('group', { name: 'Tập thân trên' }).getByLabel('Thứ Ba'),
    ).toBeChecked();
    const parQ = readinessRow(page, 'Bảng câu hỏi sức khoẻ PAR-Q+');
    await parQ.getByText('Cập nhật bảng câu hỏi sức khoẻ PAR-Q+').click();
    await expect(parQ.getByRole('combobox').first()).toHaveValue('yes');
    await expect(parQ.getByRole('combobox').last()).toHaveValue('no');
  },
);

profileTest(
  'thiết lập hiện tình trạng đồng bộ, cách bổ sung nhiệt và dẫn tới dữ liệu lập plan',
  async ({ page, sessionId }) => {
    await mockReadiness({ page, sessionId }, { decision: 'blocked', status: { pain: 'missing' } });
    let synced = false;
    await page.route(
      (url) => url.pathname === '/api/sync/status',
      (route) =>
        route.fulfill({
          json: { source: 'intervals_icu', lastSyncedAt: synced ? when : null },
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
  },
);

profileTest(
  'thiếu một mục bắt buộc thì khoá nút và chỉ rõ mục cần bổ sung',
  async ({ page, sessionId }) => {
    await mockReadiness({ page, sessionId }, { decision: 'blocked', status: { pain: 'missing' } });
    await page.goto(DATA_PAGE);
    const action = page.getByRole('button', { name: 'Lập plan · còn thiếu 1 mục' });
    await expect(action).toBeDisabled();
    await expect(action).toHaveAccessibleDescription(/Đau hiện tại/);
    await expect(
      readinessRow(page, 'Đau hiện tại').getByText('Thiếu', { exact: true }),
    ).toBeVisible();
    await expect(page.getByRole('img', { name: 'Mục bắt buộc đã đủ 11 trên 12' })).toBeVisible();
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
    const pain = readinessRow(page, 'Đau hiện tại');
    await expect(pain.getByText('Cần cập nhật', { exact: true })).toBeVisible();
    await pain.getByRole('link', { name: 'Xác nhận mức đau' }).click();
    const form = page.getByRole('region', { name: 'Đau hiện tại' });
    await form.getByRole('button', { name: 'Thêm vị trí đau' }).click();
    await form.getByLabel('Vị trí 1', { exact: true }).fill('Gối trái');
    await form.getByLabel('Mức đau (0–10) cho vị trí 1').fill('3');
    await form.getByRole('button', { name: 'Lưu xác nhận' }).click();
    await expect(pain.getByText('Đủ', { exact: true })).toBeVisible();
    const action = page.getByRole('button', { name: 'Xếp buổi test' });
    await expect(action).toBeEnabled();
    const nextDraft = page.waitForRequest(
      (request) => new URL(request.url()).pathname === DRAFT_API,
    );
    await action.click();
    expect(attemptOf((await nextDraft).url())).toBe(api.attempts.at(-1));
  },
);

profileTest(
  'PAR-Q+ có câu Có chỉ mở phương án chạy nhẹ và khuyên hỏi bác sĩ',
  async ({ page, sessionId }) => {
    const api = await mockReadiness(
      { page, sessionId },
      { decision: 'blocked', status: { par_q: 'missing' } },
    );
    await page.route(
      (url) => url.pathname === PATCH_API,
      async (route) => {
        expect(attemptOf(route.request().url())).toBe(api.attempts.at(-1));
        expect(ProfilePatchSchema.parse(route.request().postDataJSON())).toEqual({
          parQ: { version: '2023', answers: [true, false, false, false, false, false, false] },
        });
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
    await row.getByText('Bổ sung bảng câu hỏi sức khoẻ PAR-Q+', { exact: true }).click();
    const answers = row.getByRole('combobox');
    await expect(answers).toHaveCount(7);
    for (let index = 0; index < 7; index += 1) {
      await answers.nth(index).selectOption(index === 0 ? 'yes' : 'no');
    }
    await row.getByRole('button', { name: 'Lưu xác nhận' }).click();
    await expect(row.getByText('Đủ', { exact: true })).toBeVisible();
    await expect(page.getByText(/Hãy hỏi bác sĩ trước khi tập/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Lập plan chạy nhẹ' })).toBeEnabled();
    await expect(page.getByRole('button', { name: 'Xếp buổi test' })).toHaveCount(0);
    await expectNoAxeViolations(page);
  },
);

profileTest(
  'lưu xác nhận đau qua API thật và yêu cầu xác nhận lại khi mở lượt mới',
  async ({ page, sessionId }) => {
    expect(sessionId).toBeTruthy();
    await page.goto(DATA_PAGE);
    const pain = readinessRow(page, 'Đau hiện tại');
    await expect(pain.getByText('Thiếu', { exact: true })).toBeVisible();
    await pain.getByRole('link', { name: 'Xác nhận mức đau' }).click();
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
        elevationGainM: 42,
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
  await page.getByLabel('Ngày race').fill('2027-01-10');
  await page.getByRole('button', { name: 'Bổ sung dữ liệu lập plan' }).click();
  const race = readinessRow(page, 'Cự ly, ngày giờ và tổng leo dốc');
  await expect(race.getByLabel('Ngày race')).toHaveValue('2027-01-10');
  await expect(race.getByLabel('Giờ xuất phát')).toHaveValue('');
  await expect(race.getByLabel('Tổng leo dốc (m)')).toHaveValue('');
  await race.getByLabel('Giờ xuất phát').fill('05:30');
  await race.getByLabel('Tổng leo dốc (m)').fill('42');
  await race.getByRole('button', { name: 'Lưu xác nhận' }).click();
  const preview = page.waitForResponse((response) => new URL(response.url()).pathname === path);
  await page.getByRole('button', { name: 'Lập plan', exact: true }).click();
  expect((await preview).status()).toBe(200);
});
