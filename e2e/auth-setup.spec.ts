import { expect, test } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './helpers/a11y';
import { E2E_SETUP_TOKEN, addVirtualAuthenticator } from './helpers/auth';

/*
 * Project `auth-setup` (Chromium, chạy trước mọi project khác): DB test phải chưa có người dùng
 * thì mới thiết lập được, nên xoá hết rồi đi đúng luồng thật bằng passkey ảo (T06).
 */
test.describe.configure({ mode: 'serial' });

const originOf = (baseURL: string | undefined) => new URL(baseURL ?? '').origin;

test('thiết lập lần đầu bằng SETUP_TOKEN, đăng xuất rồi đăng nhập lại bằng passkey', async ({
  page,
  request,
  baseURL,
}) => {
  const Origin = originOf(baseURL);
  const reset = await request.post('/api/__test__/reset-auth', { headers: { Origin } });
  expect(reset.status()).toBe(204);

  await addVirtualAuthenticator(page);
  await page.goto('/setup');
  await expect(page.getByRole('heading', { level: 1, name: 'Thiết lập' })).toBeVisible();
  await expectNoSeriousA11yViolations(page);

  await page.getByLabel('Tên hiển thị').fill('Penn');
  // Mã sai: lỗi gắn vào ô "Mã thiết lập" và focus quay về ô đó.
  const tokenField = page.getByLabel('Mã thiết lập');
  await tokenField.fill('x'.repeat(40));
  await page.getByRole('button', { name: 'Tạo passkey' }).click();
  await expect(tokenField).toHaveAttribute('aria-invalid', 'true');
  await expect(tokenField).toHaveAccessibleDescription(/Mã thiết lập không đúng\./);
  await expect(tokenField).toBeFocused();

  await tokenField.fill(E2E_SETUP_TOKEN);
  await page.getByRole('button', { name: 'Tạo passkey' }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Thiết lập Run Planner' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Để sau, vào app' }).click();
  await expect(page.getByText('Xin chào, Penn.')).toBeVisible();

  // SETUP_TOKEN chỉ dùng được một lần: đã có người dùng thì thiết lập đóng.
  const again = await request.post('/api/auth/setup/options', {
    headers: { Origin },
    data: { setupToken: E2E_SETUP_TOKEN, displayName: 'Kẻ lạ' },
  });
  expect(again.status()).toBe(409);

  await page.getByRole('link', { name: 'Cài đặt bảo mật' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Cài đặt' })).toBeVisible();
  await page.getByRole('button', { name: 'Đăng xuất', exact: true }).click();
  const signIn = page.getByRole('button', { name: 'Đăng nhập bằng passkey' });
  await expect(signIn).toBeVisible();

  await signIn.click();
  await expect(page.getByText('Xin chào, Penn.')).toBeVisible();
});

test('đã có tài khoản thì màn thiết lập báo đã thiết lập, không tạo passkey', async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await addVirtualAuthenticator(page);
  await page.goto(`${baseURL}/setup`);
  await page.getByLabel('Tên hiển thị').fill('Kẻ lạ');
  await page.getByLabel('Mã thiết lập').fill(E2E_SETUP_TOKEN);
  await page.getByRole('button', { name: 'Tạo passkey' }).click();
  await expect(page.getByRole('alert')).toContainText('App đã được thiết lập');
  await context.close();
});
