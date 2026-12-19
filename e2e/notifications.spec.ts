import { expect, test, type Page } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './helpers/a11y';
import { signInForTest } from './helpers/auth';

const PUBLIC_KEY = `B${'A'.repeat(86)}`;
const ENDPOINT = 'https://web.push.apple.com/QGuQyavXutnMrXp_g';

/**
 * Push API giả (T30): trình duyệt test không có dịch vụ push thật. Ghi lại lần xin quyền và đăng ký
 * vào `window.__push` để test kiểm. `permission` là kết quả người dùng chọn khi được hỏi.
 */
async function mockPush(page: Page, permission: NotificationPermission) {
  await page.addInitScript(
    ({ permission, endpoint }) => {
      const state = { asked: 0, subscribed: false, unsubscribed: false, current: 'default' };
      (window as unknown as { __push: typeof state }).__push = state;
      const subscription = {
        endpoint,
        toJSON: () => ({
          endpoint,
          keys: { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) },
        }),
        unsubscribe: () => {
          state.unsubscribed = true;
          state.subscribed = false;
          return Promise.resolve(true);
        },
      };
      const pushManager = {
        getSubscription: () => Promise.resolve(state.subscribed ? subscription : null),
        subscribe: () => {
          state.subscribed = true;
          return Promise.resolve(subscription);
        },
      };
      const registration = { pushManager };
      class FakeNotification {
        static get permission() {
          return state.current;
        }
        static requestPermission() {
          state.asked += 1;
          state.current = permission;
          return Promise.resolve(permission);
        }
      }
      Object.assign(window, { Notification: FakeNotification, PushManager: class {} });
      const container = navigator.serviceWorker;
      Object.defineProperty(container, 'ready', { value: Promise.resolve(registration) });
      Object.defineProperty(container, 'getRegistration', {
        value: () => Promise.resolve(registration),
      });
    },
    { permission, endpoint: ENDPOINT },
  );
}

const pushState = (page: Page) =>
  page.evaluate(
    () => (window as unknown as { __push: { asked: number; subscribed: boolean } }).__push,
  );

test('bật và tắt thông báo bằng nút, chỉ xin quyền khi bấm (T30)', async ({
  page,
  context,
  baseURL,
}) => {
  await signInForTest(context, baseURL ?? '');
  await mockPush(page, 'granted');
  await page.route('**/api/push/config', (route) =>
    route.fulfill({ json: { publicKey: PUBLIC_KEY } }),
  );
  const saved: unknown[] = [];
  const removed: unknown[] = [];
  await page.route('**/api/push/subscription', (route) => {
    const request = route.request();
    (request.method() === 'PUT' ? saved : removed).push(request.postDataJSON());
    return route.fulfill({ status: 204 });
  });

  await page.goto('/settings/security');
  const section = page.locator('#settings-notifications');
  await section.scrollIntoViewIfNeeded();
  await expect(section.getByText('Đang tắt', { exact: true })).toBeVisible();
  expect((await pushState(page)).asked).toBe(0);
  await expectNoSeriousA11yViolations(page);

  const enable = section.getByRole('button', { name: 'Bật thông báo' });
  expect((await enable.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  await enable.click();
  await expect(section.getByText('Đang bật', { exact: true })).toBeVisible();
  expect(await pushState(page)).toMatchObject({ asked: 1, subscribed: true });
  expect(saved).toEqual([
    { endpoint: ENDPOINT, keys: { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) } },
  ]);

  await section.getByRole('button', { name: 'Tắt thông báo trên máy này' }).click();
  await expect(section.getByText('Đang tắt', { exact: true })).toBeVisible();
  expect(removed).toEqual([{ endpoint: ENDPOINT }]);
  expect((await pushState(page)).subscribed).toBe(false);
});

test('từ chối quyền thì báo cách bật lại, app vẫn dùng được (T30)', async ({
  page,
  context,
  baseURL,
}) => {
  await signInForTest(context, baseURL ?? '');
  await mockPush(page, 'denied');
  await page.route('**/api/push/config', (route) =>
    route.fulfill({ json: { publicKey: PUBLIC_KEY } }),
  );
  let saved = false;
  await page.route('**/api/push/subscription', (route) => {
    saved = true;
    return route.fulfill({ status: 204 });
  });

  await page.goto('/settings/security');
  const section = page.locator('#settings-notifications');
  await section.scrollIntoViewIfNeeded();
  await section.getByRole('button', { name: 'Bật thông báo' }).click();
  await expect(section.getByText('Đã chặn', { exact: true })).toBeVisible();
  await expect(section.getByText(/mở Cài đặt của máy/)).toBeVisible();
  expect(saved).toBe(false);
  await expect(page.getByRole('region', { name: 'Kết nối' })).toBeVisible();
});

test('máy chủ chưa có khoá VAPID thì không có nút bật (T30)', async ({
  page,
  context,
  baseURL,
}) => {
  await signInForTest(context, baseURL ?? '');
  await mockPush(page, 'granted');
  await page.goto('/settings/security');
  const section = page.locator('#settings-notifications');
  await section.scrollIntoViewIfNeeded();
  await expect(section.getByText('Chưa bật trên máy chủ')).toBeVisible();
  await expect(section.getByRole('button', { name: 'Bật thông báo' })).toHaveCount(0);
});
