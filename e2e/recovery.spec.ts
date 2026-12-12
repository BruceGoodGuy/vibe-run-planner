import { randomInt } from 'node:crypto';
import {
  expect,
  test,
  type APIRequestContext,
  type APIResponse,
  type Page,
  type Route,
} from '@playwright/test';
import { softAuthenticator } from '../apps/app/src/worker/testing/soft-authenticator';
import { expectNoSeriousA11yViolations } from './helpers/a11y';
import { addTestPasskey, addVirtualAuthenticator, signInForTest } from './helpers/auth';

/*
 * Mã khôi phục (T07): MRecovery + Turnstile, khoá theo IP, khối mã ở MSecurity.
 *
 * Hạn mức khoá tính theo IP (`CF-Connecting-IP`); chạy local thiếu header thì mọi test dùng chung
 * 127.0.0.1. Vì vậy mọi lượt gọi /api/auth/recovery trong file này đều gắn IP riêng của từng test.
 */

const RECOVERY_PATH = '/api/auth/recovery';
const CODES_PATH = '/api/account/recovery-codes';
/** Secret Turnstile test của env.test luôn nhận token giả này khi gọi API trực tiếp. */
const DUMMY_TURNSTILE_TOKEN = 'XXXX.DUMMY.TOKEN.XXXX';
/** 16 ký tự ID bộ + vị trí `01`–`10` + 26 ký tự bí mật (Base32), chia 11 nhóm 4 ký tự. */
const CODE_FORMAT = /^(?:[A-Z2-7]{4}-){4}(?:0[1-9]|10)[A-Z2-7]{2}(?:-[A-Z2-7]{4}){6}$/;
type SoftwarePasskey = Awaited<ReturnType<typeof softAuthenticator>>;

/** IPv6 tài liệu (RFC 3849), mỗi test một mạng /64 riêng: khoá của test này không chạm test khác. */
function uniqueIp(): string {
  const hex = () => randomInt(0x10000).toString(16);
  return `2001:db8:${hex()}:${hex()}::1`;
}

/** Mã đúng định dạng (bộ mã không tồn tại): server chạy hết đường kiểm rồi báo sai. */
function wellFormedWrongCode(): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const pick = (n: number) => Array.from({ length: n }, () => alphabet[randomInt(32)]).join('');
  const raw = `${pick(16)}01${pick(26)}`;
  return (raw.match(/.{4}/g) ?? []).join('-');
}

async function expectApiError(res: APIResponse, status: number, code: string): Promise<void> {
  expect(res.status(), res.url()).toBe(status);
  expect(await res.json()).toMatchObject({ error: { code } });
}

/** Gọi API khôi phục với IP riêng, request không mang cookie nào. */
function recover(api: APIRequestContext, origin: string, ip: string, code: string) {
  return api.post(RECOVERY_PATH, {
    headers: { Origin: origin, 'CF-Connecting-IP': ip },
    data: { code, turnstileToken: DUMMY_TURNSTILE_TOKEN },
  });
}

/**
 * Người dùng có passkey (authenticator phần mềm) và một bộ 10 mã. Chỉ dùng request riêng (không
 * chung cookie với trang) nên trang vẫn ở trạng thái chưa đăng nhập.
 */
async function userWithCodes(
  playwright: { request: { newContext(o: { baseURL: string }): Promise<APIRequestContext> } },
  origin: string,
  displayName: string,
): Promise<{ userId: string; codes: string[]; device: SoftwarePasskey }> {
  const api = await playwright.request.newContext({ baseURL: origin });
  try {
    const signed = await api.post('/api/__test__/session', {
      headers: { Origin: origin },
      data: { displayName },
    });
    expect(signed.status()).toBe(200);
    const { userId, sessionId } = (await signed.json()) as { userId: string; sessionId: string };
    const device = await softAuthenticator(origin);
    await addTestPasskey(api, origin, userId, await device.exportForTest());

    const headers = { Origin: origin, Cookie: `__Host-session=${sessionId}` };
    const challenge = await api.post('/api/account/reauth/options', {
      headers,
      data: { purpose: 'replace_recovery' },
    });
    expect(challenge.status()).toBe(200);
    const { options } = (await challenge.json()) as { options: Record<string, unknown> };
    const created = await api.post('/api/account/recovery-codes', {
      headers,
      data: { reauth: await device.get(options) },
    });
    expect(created.status()).toBe(201);
    const { codes } = (await created.json()) as { codes: string[] };
    expect(codes).toHaveLength(10);
    return { userId, codes, device };
  } finally {
    await api.dispose();
  }
}

/** Gắn IP riêng cho lượt gửi mã từ trang (trình duyệt không tự đặt `CF-Connecting-IP`). */
async function routeRecoveryIp(page: Page, ip: string): Promise<void> {
  await page.route(`**${RECOVERY_PATH}`, (route) =>
    route.continue({ headers: { ...route.request().headers(), 'cf-connecting-ip': ip } }),
  );
}

/** Đợi widget Turnstile (site key test luôn qua) điền token vào ô ẩn của nó. */
async function waitForTurnstileToken(page: Page): Promise<void> {
  await expect(
    page.getByTestId('turnstile').locator('input[name="cf-turnstile-response"]'),
  ).toHaveValue(/.+/, { timeout: 30_000 });
}

/** Widget vẽ iframe trong shadow root đóng: kiểm qua danh sách frame của trang. */
async function expectTurnstileFrame(page: Page): Promise<void> {
  await expect
    .poll(
      () => page.frames().some((f) => f.url().startsWith('https://challenges.cloudflare.com/')),
      {
        timeout: 30_000,
      },
    )
    .toBe(true);
}

async function submitCode(page: Page, code: string): Promise<void> {
  await page.getByLabel('Mã gồm 44 ký tự').fill(code);
  await waitForTurnstileToken(page);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
}

/** Thay hộp thoại hệ điều hành bằng passkey phần mềm, vẫn ký challenge thật của Worker. */
async function useSoftwarePasskey(page: Page, device: SoftwarePasskey) {
  await page.exposeFunction('signPasskeyForTest', (challenge: string, rpId?: string) =>
    device.get({ challenge, rpId }),
  );
  await page.addInitScript(() => {
    // WebKit trên Windows có thể không cung cấp WebAuthn của hệ điều hành.
    if (typeof window.PublicKeyCredential !== 'function') {
      Object.defineProperty(window, 'PublicKeyCredential', { value: class {} });
    }
    const decode = (value: string) => {
      const base64 = value.replaceAll('-', '+').replaceAll('_', '/');
      const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=');
      return Uint8Array.from(atob(padded), (char) => char.charCodeAt(0)).buffer;
    };
    Object.defineProperty(navigator, 'credentials', {
      configurable: true,
      value: {
        async get({ publicKey }: { publicKey: { challenge: ArrayBuffer; rpId?: string } }) {
          const sign = Reflect.get(window, 'signPasskeyForTest') as (
            challenge: string,
            rpId?: string,
          ) => ReturnType<SoftwarePasskey['get']>;
          const challenge = btoa(String.fromCharCode(...new Uint8Array(publicKey.challenge)))
            .replaceAll('+', '-')
            .replaceAll('/', '_')
            .replace(/=+$/, '');
          const credential = await sign(challenge, publicKey.rpId);
          return {
            ...credential,
            rawId: decode(credential.rawId),
            response: {
              clientDataJSON: decode(credential.response.clientDataJSON),
              authenticatorData: decode(credential.response.authenticatorData),
              signature: decode(credential.response.signature),
              userHandle: null,
            },
            getClientExtensionResults: () => ({}),
          };
        },
      },
    });
  });
}

/** Gửi POST tới Worker, kể cả khi WebKit không gửi cookie Secure trên localhost. */
function saveCodes(route: Route, sessionId: string) {
  return route.fetch({
    headers: { ...route.request().headers(), cookie: `__Host-session=${sessionId}` },
  });
}

/** Ngày mẫu của docs/TESTING.md. */
const SAMPLE_DAY = new Date('2026-12-17T00:00:00.000Z');

/*
 * MRecovery không đóng băng giờ của trang: script Turnstile (bên thứ ba, nạp thật từ
 * challenges.cloudflare.com) đo thời gian bằng `Date`, giờ đứng yên thì widget không bao giờ trả
 * token. Màn này không hiện ngày giờ nào nên không cần ngày mẫu.
 */
test.describe('Màn mã khôi phục (MRecovery)', () => {
  test('mở từ MLogin, hiện đủ thành phần, đạt accessibility, quay lại được', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('link', { name: 'Dùng mã khôi phục' }).click();
    await expect(page).toHaveURL(/\/recovery$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Mã khôi phục' })).toBeVisible();
    await expect(page.getByLabel('Mã gồm 44 ký tự')).toBeVisible();
    await expectTurnstileFrame(page);
    await expect(page.getByRole('button', { name: 'Đăng nhập', exact: true })).toBeEnabled();
    await expect(page.getByText(/Sai 5 lần liên tiếp.*trong 15 phút/)).toBeVisible();
    await waitForTurnstileToken(page);
    await expectNoSeriousA11yViolations(page);

    await page.getByRole('link', { name: 'Đăng nhập', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Đăng nhập bằng passkey' })).toBeVisible();
    await expect(page).toHaveURL(/\/$/);
  });

  test('mã sai đúng định dạng: báo "Mã không đúng hoặc đã được dùng."', async ({ page }) => {
    await routeRecoveryIp(page, uniqueIp());
    await page.goto('/recovery');
    await submitCode(page, wellFormedWrongCode());
    await expect(page.getByRole('alert')).toHaveText('Mã không đúng hoặc đã được dùng.');
    await expectNoSeriousA11yViolations(page);
  });

  test('gửi lại mã sau khi lỗi dùng token Turnstile mới', async ({ page }) => {
    await page.addInitScript(() => {
      let issueToken: ((token: string) => void) | undefined;
      let issued = 0;
      const next = () => issueToken?.(`turnstile-e2e-${++issued}`);
      Reflect.set(window, 'turnstile', {
        render(container: HTMLElement, options: { callback: (token: string) => void }) {
          issueToken = options.callback;
          next();
          container.dataset.widgetReady = '';
          return 'widget-e2e';
        },
        reset: next,
        remove() {
          issueToken = undefined;
        },
      });
    });
    const tokens: string[] = [];
    await page.route(`**${RECOVERY_PATH}`, async (route) => {
      const body = route.request().postDataJSON() as { turnstileToken: string };
      tokens.push(body.turnstileToken);
      await route.fulfill({
        status: 400,
        json: { error: { code: 'recovery_invalid', message: 'Mã không đúng hoặc đã được dùng.' } },
      });
    });
    await page.goto('/recovery');
    await page.getByLabel('Mã gồm 44 ký tự').fill(wellFormedWrongCode());
    await expect(page.getByTestId('turnstile')).toHaveAttribute('data-widget-ready', '');
    const submit = page.getByRole('button', { name: 'Đăng nhập', exact: true });
    await submit.click();
    await expect(page.getByRole('alert')).toHaveText('Mã không đúng hoặc đã được dùng.');
    await submit.click();
    await expect.poll(() => tokens).toEqual(['turnstile-e2e-1', 'turnstile-e2e-2']);
  });

  test('mã đúng: sang bước thêm passkey; Chromium tạo passkey rồi vào app', async ({
    page,
    playwright,
    baseURL,
    browserName,
  }) => {
    const origin = new URL(baseURL ?? '').origin;
    const { codes } = await userWithCodes(playwright, origin, 'Khôi phục');
    await routeRecoveryIp(page, uniqueIp());
    const authenticator = browserName === 'chromium' ? await addVirtualAuthenticator(page) : null;

    await page.goto('/recovery');
    await submitCode(page, codes[0] ?? '');
    await expect(page.getByRole('heading', { level: 1, name: 'Thêm passkey' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Tạo passkey' })).toBeVisible();
    await expectNoSeriousA11yViolations(page);

    // WebKit không có passkey ảo (CDP WebAuthn): dừng ở bước thêm passkey.
    if (!authenticator) return;
    await page.getByRole('button', { name: 'Tạo passkey' }).click();
    await expect(page.getByText('Xin chào, Khôi phục.')).toBeVisible();

    await page.getByRole('link', { name: 'Cài đặt bảo mật' }).click();
    const recovery = page.getByRole('region', { name: 'Mã khôi phục' });
    await expect(recovery.getByText('Còn 9 / 10 mã')).toBeVisible();
    const log = page.getByRole('region', { name: 'Nhật ký đăng nhập' });
    const rows = log.getByRole('listitem');
    await expect(
      rows.filter({ hasText: /^Mã khôi phục/ }).filter({ hasText: 'Thành công' }),
    ).toHaveCount(1);
    // Hai passkey: một gắn sẵn qua endpoint test-only, một vừa tạo trong phiên khôi phục.
    const passkeys = page.getByRole('region', { name: 'Passkey' });
    await expect(passkeys.getByText(/thêm \d{2}\/\d{2}\/\d{4}/)).toHaveCount(2);
    await expect(
      rows.filter({ hasText: 'Passkey mới' }).filter({ hasText: 'Đã thêm' }),
    ).toHaveCount(2);
    await expect(
      rows.filter({ hasText: 'Email báo dùng mã khôi phục' }).getByText('Không gửi được'),
    ).toBeVisible();
    await expectNoSeriousA11yViolations(page);
  });

  test('IP đã bị khoá: báo "Sai quá nhiều lần…"', async ({ page, playwright, baseURL }) => {
    const origin = new URL(baseURL ?? '').origin;
    const ip = uniqueIp();
    const api = await playwright.request.newContext({ baseURL: origin });
    try {
      for (let i = 0; i < 5; i++) await recover(api, origin, ip, wellFormedWrongCode());
    } finally {
      await api.dispose();
    }

    await routeRecoveryIp(page, ip);
    await page.goto('/recovery');
    await submitCode(page, wellFormedWrongCode());
    await expect(page.getByRole('alert')).toHaveText(
      'Sai quá nhiều lần. Đăng nhập bằng mã đang khoá 15 phút.',
    );
    await expectNoSeriousA11yViolations(page);
  });

  test('phiên khôi phục hết hạn: quay về ô nhập mã mới', async ({
    page,
    context,
    playwright,
    baseURL,
  }) => {
    const origin = new URL(baseURL ?? '').origin;
    const { codes } = await userWithCodes(playwright, origin, 'Hết hạn khôi phục');
    await routeRecoveryIp(page, uniqueIp());
    await page.goto('/recovery');
    await submitCode(page, codes[0] ?? '');
    await expect(page.getByRole('heading', { level: 1, name: 'Thêm passkey' })).toBeVisible();
    // Giả lập trình duyệt đã bỏ cookie hết hạn, vẫn gọi API thật.
    await context.clearCookies({ name: '__Host-recovery' });
    await page.getByRole('button', { name: 'Tạo passkey' }).click();
    await expect(page.getByRole('alert')).toHaveText(
      'Phiên khôi phục đã hết hạn. Đăng nhập lại bằng một mã khác.',
    );
    await expect(page.getByLabel('Mã gồm 44 ký tự')).toHaveValue('');
  });
});

test.describe('API mã khôi phục', () => {
  test('mã đã dùng không dùng lại được', async ({ playwright, baseURL }) => {
    const origin = new URL(baseURL ?? '').origin;
    const { codes } = await userWithCodes(playwright, origin, 'Dùng lại');
    const code = codes[3] ?? '';
    const api = await playwright.request.newContext({ baseURL: origin });
    try {
      const ip = uniqueIp();
      expect((await recover(api, origin, ip, code)).status()).toBe(200);
      await expectApiError(await recover(api, origin, ip, code), 400, 'recovery_invalid');
    } finally {
      await api.dispose();
    }
  });

  test('sai 5 lần thì khoá IP đó, kể cả với mã đúng; IP khác vẫn thử được', async ({
    playwright,
    baseURL,
  }) => {
    const origin = new URL(baseURL ?? '').origin;
    const { codes } = await userWithCodes(playwright, origin, 'Bị khoá');
    const api = await playwright.request.newContext({ baseURL: origin });
    try {
      const ip = uniqueIp();
      for (let i = 1; i <= 4; i++) {
        await expectApiError(
          await recover(api, origin, ip, wellFormedWrongCode()),
          400,
          'recovery_invalid',
        );
      }
      await expectApiError(
        await recover(api, origin, ip, wellFormedWrongCode()),
        429,
        'recovery_locked',
      );
      await expectApiError(await recover(api, origin, ip, codes[0] ?? ''), 429, 'recovery_locked');

      await expectApiError(
        await recover(api, origin, uniqueIp(), wellFormedWrongCode()),
        400,
        'recovery_invalid',
      );
    } finally {
      await api.dispose();
    }
  });

  test('cookie __Host-recovery không mở được API cần phiên', async ({ playwright, baseURL }) => {
    const origin = new URL(baseURL ?? '').origin;
    const { codes } = await userWithCodes(playwright, origin, 'Phiên khôi phục');
    const api = await playwright.request.newContext({ baseURL: origin });
    let grant: string;
    try {
      const res = await recover(api, origin, uniqueIp(), codes[1] ?? '');
      expect(res.status()).toBe(200);
      const setCookie = res
        .headersArray()
        .find(
          (h) => h.name.toLowerCase() === 'set-cookie' && h.value.startsWith('__Host-recovery='),
        );
      grant = setCookie?.value.match(/^__Host-recovery=([^;]+)/)?.[1] ?? '';
      expect(grant).not.toBe('');
    } finally {
      await api.dispose();
    }

    const fresh = await playwright.request.newContext({ baseURL: origin });
    try {
      for (const cookie of [`__Host-recovery=${grant}`, `__Host-session=${grant}`]) {
        await expectApiError(
          await fresh.get('/api/account/me', { headers: { Cookie: cookie } }),
          401,
          'unauthorized',
        );
      }
    } finally {
      await fresh.dispose();
    }
  });
});

test.describe('Khối mã khôi phục ở MSecurity', () => {
  test.beforeEach(async ({ page }) => {
    await page.clock.setFixedTime(SAMPLE_DAY);
  });

  test('người dùng mới: "Chưa có mã khôi phục" và nút "Tạo mã"', async ({
    page,
    context,
    baseURL,
  }) => {
    await signInForTest(context, baseURL ?? '', { displayName: 'Chưa có mã' });
    await page.goto('/settings/security');
    const recovery = page.getByRole('region', { name: 'Mã khôi phục' });
    await expect(recovery.getByText('Chưa có mã khôi phục')).toBeVisible();
    await expect(recovery.getByRole('button', { name: 'Tạo mã' })).toBeVisible();
    await expectNoSeriousA11yViolations(page);
  });

  test('mất phản hồi khi tạo bộ mã: tải lại số mã và giữ lỗi trong hộp xác nhận', async ({
    page,
    context,
    request,
    playwright,
    baseURL,
  }) => {
    const origin = new URL(baseURL ?? '').origin;
    const { userId, codes, device } = await userWithCodes(playwright, origin, 'Mất phản hồi');
    expect((await recover(request, origin, uniqueIp(), codes[0] ?? '')).status()).toBe(200);
    const { sessionId } = await signInForTest(context, origin, { userId });
    await useSoftwarePasskey(page, device);
    await page.route(`**${CODES_PATH}`, async (route) => {
      if (route.request().method() !== 'POST') {
        await route.fallback();
        return;
      }
      const response = await saveCodes(route, sessionId);
      expect(response.status()).toBe(201);
      await route.abort('connectionreset');
    });

    await page.goto('/settings/security');
    const recovery = page.getByRole('region', { name: 'Mã khôi phục' });
    await expect(recovery.getByText('Còn 9 / 10 mã')).toBeVisible();
    await recovery.getByRole('button', { name: 'Tạo bộ mới' }).click();
    const dialog = page.getByRole('alertdialog', { name: 'Tạo bộ mã khôi phục mới?' });
    await dialog.getByRole('button', { name: 'Tạo bộ mã mới' }).click();
    await expect(dialog.getByRole('alert')).toHaveText(
      'Mất kết nối khi tạo mã. Bộ mã cũ có thể đã hết hiệu lực. Hãy tạo lại để có bộ mã chắc chắn dùng được.',
    );
    await expect(dialog).toContainText('10 mã chưa dùng sẽ hết hiệu lực ngay.');
    await expect(
      page.getByText('Đã tạo bộ mã mới. Bộ cũ hết hiệu lực.', { exact: true }),
    ).toHaveCount(0);
    await dialog.getByRole('button', { name: 'Huỷ' }).click();
    await expect(recovery.getByText('Còn 10 / 10 mã')).toBeVisible();
    await expect(recovery.getByRole('list', { name: 'Mã khôi phục mới' })).toHaveCount(0);
  });

  test('phản hồi tạo mã về sau khi rời Cài đặt thì báo cần tạo lại', async ({
    page,
    context,
    request,
    baseURL,
  }) => {
    const origin = new URL(baseURL ?? '').origin;
    const { userId, sessionId } = await signInForTest(context, origin);
    const device = await softAuthenticator(origin);
    await addTestPasskey(request, origin, userId, await device.exportForTest());
    await useSoftwarePasskey(page, device);
    let release!: () => void;
    const pending = new Promise<void>((resolve) => {
      release = resolve;
    });
    let markCreated!: () => void;
    const created = new Promise<void>((resolve) => {
      markCreated = resolve;
    });
    await page.route(`**${CODES_PATH}`, async (route) => {
      if (route.request().method() !== 'POST') {
        await route.fallback();
        return;
      }
      const response = await saveCodes(route, sessionId);
      expect(response.status()).toBe(201);
      markCreated();
      await pending;
      await route.fulfill({ response });
    });

    try {
      await page.goto('/settings/security');
      await page.getByRole('button', { name: 'Tạo mã', exact: true }).click();
      await created;
      await page.getByRole('link', { name: 'Hôm nay', exact: true }).click();
      await expect(page.getByRole('heading', { name: 'Hôm nay' })).toBeVisible();
      release();
      await expect(
        page.getByText('Bộ mã vừa tạo chưa được lưu. Vào Cài đặt để tạo lại.'),
      ).toBeVisible();
      await expect(
        page.getByText('Đã tạo bộ mã mới. Bộ cũ hết hiệu lực.', { exact: true }),
      ).toHaveCount(0);
      await page.getByRole('link', { name: 'Cài đặt bảo mật' }).click();
      await expect(page.getByText('Còn 10 / 10 mã')).toBeVisible();
      await expect(page.getByRole('list', { name: 'Mã khôi phục mới' })).toHaveCount(0);
    } finally {
      release();
    }
  });

  test('tạo bộ mã: hiện 10 mã một lần, chép được, ẩn khi đã lưu (Chromium)', async ({
    page,
    context,
    baseURL,
    browserName,
    request,
  }) => {
    test.skip(browserName !== 'chromium', 'WebKit không có passkey ảo (CDP WebAuthn)');
    const authenticator = await addVirtualAuthenticator(page);
    const origin = new URL(baseURL ?? '').origin;
    const { userId } = await signInForTest(context, origin, { displayName: 'Tạo mã' });
    const passkey = await (await softAuthenticator(origin)).exportForTest();
    await addTestPasskey(request, origin, userId, passkey);
    await authenticator.addCredential(passkey, userId);
    await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin });

    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/settings/security');
    const recovery = page.getByRole('region', { name: 'Mã khôi phục' });
    const create = recovery.getByRole('button', { name: 'Tạo mã', exact: true });
    await expect(create).toBeVisible();
    let releaseStatus!: () => void;
    const pendingStatus = new Promise<void>((resolve) => {
      releaseStatus = resolve;
    });
    await page.route('**/api/account/recovery-codes', async (route) => {
      if (route.request().method() === 'GET') await pendingStatus;
      await route.fallback();
    });
    await create.click();

    const list = recovery.getByRole('list', { name: 'Mã khôi phục mới' });
    await expect(list.getByRole('listitem')).toHaveCount(10);
    expect(
      await list
        .getByRole('listitem')
        .evaluateAll((items) => items.every((item) => item.scrollWidth <= item.clientWidth)),
    ).toBe(true);
    const codes = await list.getByRole('listitem').allInnerTexts();
    for (const code of codes) expect(code.trim()).toMatch(CODE_FORMAT);
    expect(new Set(codes).size).toBe(10);
    await expect(
      page.getByText('Đã tạo bộ mã mới. Bộ cũ hết hiệu lực.', { exact: true }),
    ).toBeVisible();
    await expect(recovery.getByText('Còn 10 / 10 mã')).toBeVisible();
    await expect(recovery.getByRole('button', { name: 'Tạo bộ mới' })).toBeVisible();
    await expectNoSeriousA11yViolations(page);

    await recovery.getByRole('button', { name: 'Chép cả 10 mã' }).click();
    await expect(recovery.getByRole('button', { name: 'Đã chép' })).toBeVisible();
    const clipboard = await page.evaluate(() => navigator.clipboard.readText());
    expect(clipboard.split(/\r?\n/)).toEqual(codes.map((c) => c.trim()));

    await recovery.getByRole('button', { name: 'Tôi đã lưu xong' }).click();
    await expect(list).toBeHidden();
    await expect(recovery.getByText('Còn 10 / 10 mã')).toBeVisible();
    await expect(create).toHaveCount(0);
    await recovery.getByRole('button', { name: 'Tạo bộ mới' }).click();
    const replacesNewCodes = page.getByRole('alertdialog', { name: 'Tạo bộ mã khôi phục mới?' });
    await expect(replacesNewCodes).toContainText(/10 mã chưa dùng sẽ hết hiệu lực/);
    await replacesNewCodes.getByRole('button', { name: 'Huỷ' }).click();
    releaseStatus();

    await page.reload();
    await expect(recovery.getByText('Còn 10 / 10 mã')).toBeVisible();
    await expect(recovery.getByRole('list', { name: 'Mã khôi phục mới' })).toHaveCount(0);
    for (const code of codes) await expect(page.getByText(code.trim())).toHaveCount(0);

    const used = await recover(request, origin, uniqueIp(), codes[0]?.trim() ?? '');
    expect(used.status()).toBe(200);
    await page.reload();
    await expect(recovery.getByText('Còn 9 / 10 mã')).toBeVisible();
    await recovery.getByRole('button', { name: 'Tạo bộ mới' }).click();
    const confirm = page.getByRole('alertdialog', { name: 'Tạo bộ mã khôi phục mới?' });
    await expect(confirm).toContainText(/9 mã.*hết hiệu lực/);
    await confirm.getByRole('button', { name: 'Huỷ' }).click();
    await expect(confirm).toBeHidden();
    await expect(recovery.getByText('Còn 9 / 10 mã')).toBeVisible();
  });
});
