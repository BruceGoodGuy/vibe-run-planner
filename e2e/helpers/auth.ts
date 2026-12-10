import { expect, type APIRequestContext, type BrowserContext, type Page } from '@playwright/test';

/** Trùng `env.test` trong apps/app/wrangler.jsonc và `.dev.vars.test.example`. Chỉ là giá trị test. */
export const E2E_SETUP_TOKEN = 'e2e-thiet-lap-khong-phai-secret-0123456789'; // gitleaks:allow

/**
 * Passkey ảo của Chromium (CDP WebAuthn): như Face ID luôn đồng ý. WebKit không có, nên test
 * ceremony thật chỉ chạy trên Chromium.
 */
export async function addVirtualAuthenticator(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2',
      transport: 'internal',
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
  // CDP nhận base64 chuẩn có đệm `=`.
  const base64 = (b64url: string) => Buffer.from(b64url, 'base64url').toString('base64');
  return {
    /** Gỡ passkey khỏi passkey ảo (như dùng một máy khác không có passkey đó). */
    async removeCredential(credentialId: string) {
      await cdp.send('WebAuthn.removeCredential', {
        authenticatorId,
        credentialId: base64(credentialId),
      });
    },
    /**
     * Nạp passkey có sẵn (khoá từ `softAuthenticator().exportForTest()`) vào passkey ảo, để trình
     * duyệt ký được challenge xác minh lại cho người dùng test (T07).
     */
    async addCredential(
      passkey: { credentialId: string; privateKeyPkcs8: string },
      userId: string,
    ) {
      // CDP nhận base64 chuẩn có đệm `=`.
      const base64 = (b64url: string) => Buffer.from(b64url, 'base64url').toString('base64');
      await cdp.send('WebAuthn.addCredential', {
        authenticatorId,
        credential: {
          credentialId: base64(passkey.credentialId),
          isResidentCredential: true,
          rpId: 'localhost',
          privateKey: passkey.privateKeyPkcs8,
          userHandle: Buffer.from(userId).toString('base64'),
          signCount: 0,
        },
      });
    },
  };
}

/**
 * Đăng nhập không qua passkey: endpoint test-only tạo người dùng (hoặc thêm phiên cho `userId`) rồi
 * dùng cookie phiên. `context.request` chung kho cookie với context nên `Set-Cookie` thật đã được lưu;
 * Chromium gửi được cookie `Secure` tới localhost.
 *
 * WebKit của Playwright không gửi cookie `Secure` tới http://localhost, và cách xử lý cookie khác nhau
 * giữa các hệ điều hành: nạp lại `secure: false` chạy được trên Windows nhưng không chạy trên Linux
 * (CI). Vì vậy với WebKit, chặn các request `/api/*` của trang rồi tự gửi lại bằng `route.fetch` kèm
 * cookie phiên (header `Cookie` không ghi đè được qua `route.continue`). Code chạy thật luôn đặt
 * `Secure` (kiểm ở e2e/security/session-cookie).
 */
export async function signInForTest(
  context: BrowserContext,
  baseURL: string,
  opts: { displayName?: string; userId?: string } = {},
): Promise<{ userId: string; sessionId: string }> {
  const res = await context.request.post(`${baseURL}/api/__test__/session`, {
    headers: { Origin: new URL(baseURL).origin },
    data: opts,
  });
  expect(res.status()).toBe(200);
  const body = (await res.json()) as { userId: string; sessionId: string };
  if (context.browser()?.browserType().name() !== 'webkit') return body;
  const origin = new URL(baseURL).origin;
  await context.route(
    (url) => url.origin === origin && url.pathname.startsWith('/api/'),
    async (route) => {
      const response = await route.fetch({
        headers: { ...route.request().headers(), cookie: `__Host-session=${body.sessionId}` },
      });
      await route.fulfill({ response });
    },
  );
  return body;
}

/** Làm `navigator.credentials` từ chối như khi người dùng huỷ Face ID. */
export async function rejectPasskeyPrompts(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const deny = () => Promise.reject(new DOMException('Người dùng huỷ', 'NotAllowedError'));
    Object.defineProperty(navigator, 'credentials', {
      configurable: true,
      value: { get: deny, create: deny },
    });
  });
}

/**
 * Gắn passkey của authenticator phần mềm vào người dùng test (endpoint test-only, T07): người dùng
 * tạo bằng `signInForTest` chưa có passkey nên không xác minh lại được.
 */
export async function addTestPasskey(
  request: APIRequestContext,
  origin: string,
  userId: string,
  passkey: { credentialId: string; publicKey: string },
): Promise<void> {
  const res = await request.post(`${origin}/api/__test__/passkey`, {
    headers: { Origin: origin },
    data: { userId, credentialId: passkey.credentialId, publicKey: passkey.publicKey },
  });
  expect(res.status()).toBe(204);
}
