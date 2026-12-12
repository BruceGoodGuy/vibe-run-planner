import { expect, test } from '@playwright/test';
import { softAuthenticator } from '../apps/app/src/worker/testing/soft-authenticator';
import { expectNoSeriousA11yViolations } from './helpers/a11y';
import { addTestPasskey, signInForTest } from './helpers/auth';

const LOG_PATH = '/api/account/login-log';

test.describe('Nhật ký đăng nhập (MSecurity)', () => {
  test.beforeEach(async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-12-17T00:00:00.000Z'));
  });

  test('cần phiên để đọc và hiển thị trạng thái rỗng cho người dùng mới', async ({
    page,
    context,
    baseURL,
    request,
  }) => {
    const denied = await request.get(LOG_PATH);
    expect(denied.status()).toBe(401);
    expect(await denied.json()).toMatchObject({ error: { code: 'unauthorized' } });

    await signInForTest(context, baseURL ?? '');
    let releaseLog!: () => void;
    const logPending = new Promise<void>((resolve) => {
      releaseLog = resolve;
    });
    await page.route(`**${LOG_PATH}`, async (route) => {
      await logPending;
      await route.fallback();
    });
    const loaded = page.waitForResponse((res) => new URL(res.url()).pathname === LOG_PATH);
    const log = page.getByRole('region', { name: 'Nhật ký đăng nhập' });
    try {
      await page.goto('/settings/security');
      const sessions = page.getByRole('region', { name: 'Phiên đăng nhập' });
      await expect(sessions.getByText('Đang dùng')).toBeVisible();
      await expect(log.getByText('Đang tải…')).toBeVisible();
    } finally {
      releaseLog();
    }
    const logResponse = await loaded;
    expect(logResponse.status()).toBe(200);
    expect(logResponse.headers()['cache-control']).toBe('no-store');
    expect(await logResponse.json()).toEqual({ entries: [], events: [] });

    await expect(log.getByText('Chưa có lượt đăng nhập nào.')).toBeVisible();
    await expectNoSeriousA11yViolations(page);
  });

  test('làm mới nhật ký sau thao tác bảo mật dù danh sách phiên chưa trả về', async ({
    page,
    context,
    baseURL,
    request,
  }) => {
    const origin = new URL(baseURL ?? '').origin;
    const { userId } = await signInForTest(context, origin);
    const otherSession = await request.post('/api/__test__/session', {
      headers: { Origin: origin },
      data: { userId },
    });
    expect(otherSession.status()).toBe(200);

    await page.goto('/settings/security');
    const log = page.getByRole('region', { name: 'Nhật ký đăng nhập' });
    const sessions = page.getByRole('region', { name: 'Phiên đăng nhập' });
    const revokeOthers = sessions.getByRole('button', { name: 'Đăng xuất mọi thiết bị khác' });
    await expect(log.getByText('Chưa có lượt đăng nhập nào.')).toBeVisible();
    await expect(revokeOthers).toBeVisible();

    // Giả lập một mục nhật ký có sẵn sau thao tác (lượt mã khôi phục bị chặn).
    await page.route(`**${LOG_PATH}`, (route) =>
      route.fulfill({
        json: {
          entries: [
            {
              id: 'recovery-entry',
              at: '2026-12-16T23:41:00.000Z',
              method: 'recovery',
              result: 'locked',
              deviceLabel: null,
              country: null,
            },
          ],
          events: [],
        },
      }),
    );
    let releaseSessions!: () => void;
    const sessionsPending = new Promise<void>((resolve) => {
      releaseSessions = resolve;
    });
    await page.route('**/api/account/sessions', async (route) => {
      await sessionsPending;
      await route.fallback();
    });
    try {
      await revokeOthers.click();
      const dialog = page.getByRole('alertdialog', { name: 'Đăng xuất mọi thiết bị khác?' });
      await dialog.getByRole('button', { name: 'Đăng xuất mọi thiết bị khác' }).click();
      await expect(dialog).toBeHidden();
      const row = log.getByRole('listitem').filter({ hasText: 'Bị chặn' });
      await expect(row.getByText('Mã khôi phục', { exact: true })).toBeVisible();
      await expect(revokeOthers).toBeVisible();
    } finally {
      releaseSessions();
    }
    await expect(revokeOthers).toBeHidden();
    await expectNoSeriousA11yViolations(page);
  });

  test('hiển thị kết quả và thiết bị của các lần đăng nhập passkey', async ({
    page,
    context,
    baseURL,
    request,
  }) => {
    const origin = new URL(baseURL ?? '').origin;
    const { userId } = await signInForTest(context, origin);
    // Authenticator phần mềm tạo chữ ký thật cho API, chạy được trên cả hai profile.
    const device = await softAuthenticator(origin);
    await addTestPasskey(request, origin, userId, await device.exportForTest());

    const signIn = async (clientOrigin: string, userAgent: string) => {
      const challenge = await request.post('/api/auth/login/options', {
        headers: { Origin: origin },
      });
      expect(challenge.status()).toBe(200);
      const { options } = (await challenge.json()) as { options: Record<string, unknown> };
      return request.post('/api/auth/login/verify', {
        headers: { Origin: origin, 'User-Agent': userAgent },
        data: { response: await device.get(options, clientOrigin) },
      });
    };
    expect((await signIn('https://example.test', 'Safari/605.1 iPad')).status()).toBe(400);
    expect((await signIn(origin, 'Safari/605.1 iPhone')).status()).toBe(200);

    await page.goto('/settings/security');
    const log = page.getByRole('region', { name: 'Nhật ký đăng nhập' });
    const successes = log.getByRole('listitem').filter({ hasText: 'Safari · iPhone' });
    await expect(successes.getByText('Thành công', { exact: true })).toBeVisible();
    const failures = log.getByRole('listitem').filter({ hasText: 'Safari · iPad' });
    await expect(failures.getByText('Thất bại', { exact: true })).toBeVisible();
    await expectNoSeriousA11yViolations(page);
  });
});
