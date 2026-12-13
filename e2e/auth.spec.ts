import { expect, test } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './helpers/a11y';
import { softAuthenticator } from '../apps/app/src/worker/testing/soft-authenticator';
import {
  addTestPasskey,
  addVirtualAuthenticator,
  rejectPasskeyPrompts,
  signInForTest,
} from './helpers/auth';

/*
 * Đăng nhập passkey (T06) trên iPhone (WebKit) và desktop (Chromium). WebKit không có passkey ảo:
 * lấy phiên qua endpoint test-only; luồng passkey thật chạy ở Chromium và project `auth-setup`.
 */

const base = (baseURL: string | undefined) => baseURL ?? '';

test.describe('Màn đăng nhập (MLogin)', () => {
  test('hiện đúng, đạt accessibility, báo lỗi khi passkey bị huỷ', async ({ page }) => {
    await rejectPasskeyPrompts(page);
    await page.goto('/');
    const mobile = (page.viewportSize()?.width ?? 0) < 900;
    await expect(
      page.getByRole('heading', { level: 1, name: mobile ? 'Run Planner' : 'Đăng nhập' }),
    ).toBeVisible();
    await expect(
      page.getByText(
        mobile
          ? 'Face ID, Touch ID hoặc khoá bảo mật'
          : 'Không cần mật khẩu. Dùng Face ID, Touch ID hoặc khoá màn hình của máy.',
      ),
    ).toBeVisible();
    await expectNoSeriousA11yViolations(page);

    await page.getByRole('button', { name: 'Đăng nhập bằng passkey' }).click();
    await expect(page.getByRole('alert')).toContainText('Passkey không khớp hoặc đã bị huỷ');
    await expectNoSeriousA11yViolations(page);
  });
});

test.describe('Màn bảo mật (MSecurity)', () => {
  test('phiên hết giữa thao tác trong Cài đặt thì về màn đăng nhập', async ({
    page,
    context,
    request,
    baseURL,
  }) => {
    const origin = new URL(base(baseURL)).origin;
    const { userId } = await signInForTest(context, origin);
    const other = await request.post('/api/__test__/session', {
      headers: { Origin: origin },
      data: { userId },
    });
    expect(other.status()).toBe(200);

    await page.goto('/settings/security');
    await page.getByRole('button', { name: 'Đăng xuất mọi thiết bị khác' }).click();
    await page.route('**/api/account/sessions/revoke-others', (route) =>
      route.fulfill({
        status: 401,
        json: { error: { code: 'unauthorized', message: 'Phiên đã hết.' } },
      }),
    );
    const dialog = page.getByRole('alertdialog', { name: 'Đăng xuất mọi thiết bị khác?' });
    await dialog.getByRole('button', { name: 'Đăng xuất mọi thiết bị khác' }).click();
    await expect(page.getByRole('button', { name: 'Đăng nhập bằng passkey' })).toBeVisible();
    await expect(dialog).toHaveCount(0);
  });

  test('không có nút xoá khi còn đúng một passkey', async ({ page, context, request, baseURL }) => {
    const origin = new URL(base(baseURL)).origin;
    const { userId } = await signInForTest(context, origin);
    const passkey = await (await softAuthenticator(origin)).exportForTest();
    await addTestPasskey(request, origin, userId, passkey);

    await page.goto('/settings/security');
    const passkeys = page.getByRole('region', { name: 'Passkey' });
    await expect(passkeys.getByText(/thêm \d{2}\/\d{2}\/\d{4}/)).toHaveCount(1);
    await expect(passkeys.getByRole('button', { name: /Xoá passkey/ })).toHaveCount(0);
  });

  test('phản hồi /me từ lượt cũ không đăng nhập lại sau khi đăng xuất', async ({
    page,
    context,
    baseURL,
  }) => {
    const { sessionId } = await signInForTest(context, base(baseURL), { displayName: 'Phiên cũ' });
    await page.addInitScript(() => {
      const fetch = window.fetch.bind(window);
      window.fetch = async (...args) => {
        const response = await fetch(...args);
        if (response.headers.has('x-test-stale-me')) {
          const read = response.json.bind(response);
          response.json = async (): Promise<unknown> => {
            const body: unknown = await read();
            // Đợi app xử lý body và React cập nhật trước khi khẳng định vẫn ở màn đăng nhập.
            requestAnimationFrame(() =>
              requestAnimationFrame(() => {
                document.documentElement.dataset.staleMeRead = '';
              }),
            );
            return body;
          };
        }
        return response;
      };
    });
    let release!: () => void;
    const pending = new Promise<void>((resolve) => {
      release = resolve;
    });
    let markCaptured!: () => void;
    const captured = new Promise<void>((resolve) => {
      markCaptured = resolve;
    });
    let retries = false;
    let hold = true;
    await page.route('**/api/account/me', async (route) => {
      if (!retries) {
        await route.abort();
      } else if (hold) {
        hold = false;
        const response = await route.fetch({
          headers: { ...route.request().headers(), cookie: `__Host-session=${sessionId}` },
        });
        expect(response.status()).toBe(200);
        markCaptured();
        await pending;
        await route.fulfill({
          response,
          headers: { ...response.headers(), 'x-test-stale-me': '1' },
        });
      } else {
        await route.fallback();
      }
    });

    try {
      await page.goto('/');
      const retry = page.getByRole('button', { name: 'Thử lại' });
      await expect(retry).toBeVisible();
      retries = true;
      await retry.click();
      await captured;
      await retry.click();
      await page.getByRole('link', { name: 'Cài đặt bảo mật' }).click();
      await page.getByRole('button', { name: 'Đăng xuất', exact: true }).click();
      const login = page.getByRole('button', { name: 'Đăng nhập bằng passkey' });
      await expect(login).toBeVisible();
      release();
      await expect(page.locator('html')).toHaveAttribute('data-stale-me-read', '');
      await expect(login).toBeVisible();
    } finally {
      release();
    }
  });

  test('liệt kê phiên, đạt accessibility; đăng xuất thì về màn đăng nhập và phiên bị thu hồi', async ({
    page,
    context,
    request,
    baseURL,
  }) => {
    const { sessionId } = await signInForTest(context, base(baseURL), { displayName: 'Người thử' });
    await page.goto('/settings/security');
    await expect(page.getByRole('heading', { level: 1, name: 'Cài đặt' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Passkey' })).toBeVisible();
    const sessions = page.getByRole('region', { name: 'Phiên đăng nhập' });
    await expect(sessions.getByText('Đang dùng')).toBeVisible();
    await expectNoSeriousA11yViolations(page);

    await page.getByRole('button', { name: 'Đăng xuất', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Đăng nhập bằng passkey' })).toBeVisible();
    const me = await request.get('/api/account/me', {
      headers: { Cookie: `__Host-session=${sessionId}` },
    });
    expect(me.status()).toBe(401);
  });

  test('"Đăng xuất mọi thiết bị khác" chỉ gửi một lần sau khi xác nhận và giữ phiên này', async ({
    page,
    context,
    request,
    baseURL,
  }) => {
    const mine = await signInForTest(context, base(baseURL), { displayName: 'Hai máy' });
    // Phiên thứ hai của cùng người, ở "máy khác" (request riêng, không chung cookie với trang).
    const otherRes = await request.post('/api/__test__/session', {
      headers: { Origin: new URL(base(baseURL)).origin },
      data: { userId: mine.userId },
    });
    const other = (await otherRes.json()) as { sessionId: string };
    expect(otherRes.status()).toBe(200);
    const cookie = (id: string) => ({ headers: { Cookie: `__Host-session=${id}` } });
    const actionPath = '/api/account/sessions/revoke-others';
    let actions = 0;
    page.on('request', (req) => {
      if (req.method() === 'POST' && new URL(req.url()).pathname === actionPath) actions += 1;
    });

    await page.goto('/settings/security');
    const sessions = page.getByRole('region', { name: 'Phiên đăng nhập' });
    await expect(sessions.getByRole('listitem')).toHaveCount(3); // 2 phiên + nút
    const open = sessions.getByRole('button', { name: 'Đăng xuất mọi thiết bị khác' });
    const dialog = page.getByRole('alertdialog', { name: 'Đăng xuất mọi thiết bị khác?' });
    await open.click();
    const cancel = dialog.getByRole('button', { name: 'Huỷ' });
    await expect(cancel).toBeFocused();
    await cancel.click();
    await expect(dialog).toBeHidden();
    expect(actions).toBe(0);
    expect((await request.get('/api/account/me', cookie(other.sessionId))).status()).toBe(200);

    await open.click();
    await dialog.getByRole('button', { name: 'Đăng xuất mọi thiết bị khác' }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText('Đã đăng xuất mọi thiết bị khác.', { exact: true })).toBeVisible();
    await expect(sessions.getByText('Đang dùng')).toBeVisible();

    expect(actions).toBe(1);
    expect((await request.get('/api/account/me', cookie(other.sessionId))).status()).toBe(401);
    expect((await request.get('/api/account/me', cookie(mine.sessionId))).status()).toBe(200);
  });

  test('thêm passkey cho thiết bị này rồi đăng nhập bằng nó (Chromium)', async ({
    page,
    context,
    baseURL,
    browserName,
    request,
  }) => {
    test.skip(browserName !== 'chromium', 'WebKit không có passkey ảo (CDP WebAuthn)');
    const authenticator = await addVirtualAuthenticator(page);
    const origin = new URL(base(baseURL)).origin;
    const { userId } = await signInForTest(context, origin, { displayName: 'Thêm passkey' });
    // Passkey đang có của người dùng nằm trong passkey ảo: dùng để xác minh lại (T07).
    const existing = await (await softAuthenticator(origin)).exportForTest();
    await addTestPasskey(request, origin, userId, existing);
    await authenticator.addCredential(existing, userId);

    // Passkey ảo đang giữ passkey cũ, nằm trong excludeCredentials nên trình duyệt sẽ từ chối tạo
    // (WebAuthn §5.1.3). Khi server đã xác minh lại và trả options đăng ký, gỡ passkey cũ ra như
    // chuyển sang máy khác. Không sửa dữ liệu trả về.
    await page.route('**/api/account/passkeys/options', async (route) => {
      const response = await route.fetch();
      await authenticator.removeCredential(existing.credentialId);
      await route.fulfill({ response });
    });

    await page.goto('/settings/security');
    await page.getByRole('button', { name: '+ Thêm passkey cho thiết bị khác' }).click();
    const addPasskey = page.getByRole('dialog', { name: 'Thêm passkey' });
    await expect(addPasskey).toBeVisible();
    await addPasskey.getByRole('button', { name: 'Thêm passkey', exact: true }).click();
    await expect(page.getByText('Đã thêm passkey.', { exact: true })).toBeVisible();
    const passkeys = page.getByRole('region', { name: 'Passkey' });
    await expect(passkeys.getByText(/thêm \d{2}\/\d{2}\/\d{4}/)).toHaveCount(2);

    await page.getByRole('button', { name: 'Đăng xuất', exact: true }).click();
    await page.getByRole('button', { name: 'Đăng nhập bằng passkey' }).click();
    await expect(page.getByText('Xin chào, Thêm passkey.')).toBeVisible();
  });
});
