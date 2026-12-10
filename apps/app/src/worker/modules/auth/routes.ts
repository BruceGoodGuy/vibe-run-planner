import {
  AddPasskeyVerifyRequestSchema,
  LoginVerifyRequestSchema,
  ReauthOptionsRequestSchema,
  ReauthRequestSchema,
  RecoveryRequestSchema,
  SetupOptionsRequestSchema,
  SetupVerifyRequestSchema,
  type LoginLogResponse,
  type MeResponse,
  type PasskeyListResponse,
  type PasskeyOptionsResponse,
  type RecoveryCodesResponse,
  type RecoveryConfigResponse,
  type RecoveryStatusResponse,
  type SessionListResponse,
} from '@run-planner/contracts';
import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { getCookie } from 'hono/cookie';
import type { AppEnv } from '../../lib/app-env';
import { apiError } from '../../lib/errors';
import { SESSION_COOKIE, type Session } from '../../lib/session';
import {
  RECOVERY_COOKIE,
  clearRecoveryCookie,
  clearSessionCookie,
  setRecoveryCookie,
  setSessionCookie,
} from './cookie';
import { deviceLabel } from './device-label';
import { AUTH_BODY_LIMIT_BYTES, RP_NAME } from './policy';
import type { RelyingParty } from './ports';
import type { AuthError, AuthService, ClientInfo } from './service';

type Ctx = Context<AppEnv>;

export interface AuthRouteDeps {
  /** Service gắn với D1 của request (composition root dựng). */
  readonly serviceFor: (c: Ctx) => AuthService;
}

/** RP ID là host hiện tại của Worker (task T06); origin đầy đủ để thư viện so với clientDataJSON. */
function relyingParty(c: Ctx): RelyingParty {
  const url = new URL(c.req.url);
  return { id: url.hostname, name: RP_NAME, origin: url.origin };
}

function clientInfo(c: Ctx): ClientInfo {
  // Cloudflare gắn quốc gia vào `request.cf`; không lưu IP (Penn 2026-12-08).
  const cf = (c.req.raw as { cf?: { country?: unknown } }).cf;
  const country =
    typeof cf?.country === 'string' && /^[A-Z]{2}$/.test(cf.country) ? cf.country : null;
  return { deviceLabel: deviceLabel(c.req.header('User-Agent')), country };
}

type ErrorStatus = 400 | 403 | 404 | 409 | 429 | 503;

const ERRORS: Record<AuthError, { status: ErrorStatus; message: string }> = {
  setup_disabled: { status: 404, message: 'Không tìm thấy' },
  setup_token_invalid: { status: 403, message: 'Mã thiết lập không đúng.' },
  setup_closed: { status: 409, message: 'App đã được thiết lập. Hãy đăng nhập bằng passkey.' },
  passkey_invalid: { status: 400, message: 'Passkey không khớp hoặc đã bị huỷ. Thử lại.' },
  passkey_exists: { status: 409, message: 'Passkey này đã có trong tài khoản.' },
  last_passkey: { status: 409, message: 'Không xoá được passkey cuối cùng.' },
  not_found: { status: 404, message: 'Không tìm thấy' },
  reauth_failed: { status: 403, message: 'Chưa xác minh được passkey. Thử lại.' },
  recovery_unavailable: {
    status: 503,
    message: 'Đăng nhập bằng mã khôi phục đang tắt. Dùng passkey trên thiết bị khác.',
  },
  turnstile_failed: { status: 403, message: 'Chưa qua bước xác minh. Làm lại ô xác minh rồi thử.' },
  turnstile_unavailable: { status: 503, message: 'Chưa xác minh được lúc này. Thử lại sau.' },
  recovery_invalid: { status: 400, message: 'Mã không đúng hoặc đã được dùng.' },
  recovery_locked: {
    status: 429,
    message: 'Sai quá nhiều lần. Đăng nhập bằng mã đang khoá 15 phút.',
  },
  recovery_busy: { status: 429, message: 'Đang kiểm một mã khác. Chờ vài giây rồi thử lại.' },
  // 403, không phải 401: route công khai, 401 dành cho "cần phiên đăng nhập".
  recovery_expired: {
    status: 403,
    message: 'Phiên khôi phục đã hết hạn. Đăng nhập lại bằng một mã khác.',
  },
};

// `setup_disabled` trả 404 như route không tồn tại: không lộ là có màn thiết lập.
const fail = (c: Ctx, error: AuthError) =>
  apiError(
    c,
    ERRORS[error].status,
    error === 'setup_disabled' ? 'not_found' : error,
    ERRORS[error].message,
  );

const invalidBody = (c: Ctx) => apiError(c, 400, 'invalid_body', 'Dữ liệu không hợp lệ');

/**
 * IP của người gọi do Cloudflare đặt. Chạy local (vite dev, e2e) không có header này: chỉ khi đó mới
 * dùng địa chỉ loopback, production thiếu header thì luồng khôi phục từ chối.
 */
function clientIp(c: Ctx): string | null {
  const ip = c.req.header('CF-Connecting-IP');
  if (ip) return ip;
  return c.var.config.mode === 'production' ? null : '127.0.0.1';
}

/** Đọc JSON; hỏng thì `undefined` để Zod báo lỗi như body sai. */
const readJson = (c: Ctx): Promise<unknown> => c.req.json<unknown>().catch(() => undefined);

const limitBody = bodyLimit({
  maxSize: AUTH_BODY_LIMIT_BYTES,
  onError: (c) => apiError(c, 413, 'payload_too_large', 'Dữ liệu quá lớn'),
});

/**
 * `/api/auth/*`: công khai (allowlist trong require-session), rate limit 10/phút theo IP.
 * Thiết lập lần đầu bằng `SETUP_TOKEN`, đăng nhập bằng passkey hoặc mã khôi phục, đăng xuất.
 */
export function authRoutes({ serviceFor }: AuthRouteDeps): Hono<AppEnv> {
  const routes = new Hono<AppEnv>();
  routes.use('*', limitBody);

  routes.post('/setup/options', async (c) => {
    const body = SetupOptionsRequestSchema.safeParse(await readJson(c));
    if (!body.success) return invalidBody(c);
    const res = await serviceFor(c).setupOptions({ rp: relyingParty(c), ...body.data });
    return res.ok ? c.json<PasskeyOptionsResponse>(res.value) : fail(c, res.error);
  });

  routes.post('/setup/verify', async (c) => {
    const body = SetupVerifyRequestSchema.safeParse(await readJson(c));
    if (!body.success) return invalidBody(c);
    const res = await serviceFor(c).setupVerify({
      rp: relyingParty(c),
      ...body.data,
      client: clientInfo(c),
    });
    if (!res.ok) return fail(c, res.error);
    setSessionCookie(c, res.value.sessionId);
    return c.json({ ok: true });
  });

  routes.post('/login/options', async (c) => {
    const res = await serviceFor(c).loginOptions(relyingParty(c));
    return c.json<PasskeyOptionsResponse>(res);
  });

  routes.post('/login/verify', async (c) => {
    const body = LoginVerifyRequestSchema.safeParse(await readJson(c));
    if (!body.success) return invalidBody(c);
    const res = await serviceFor(c).loginVerify({
      rp: relyingParty(c),
      response: body.data.response,
      client: clientInfo(c),
    });
    if (!res.ok) return fail(c, res.error);
    setSessionCookie(c, res.value.sessionId);
    return c.json({ ok: true });
  });

  // Mã khôi phục (T07). Site key công khai cho widget Turnstile của MRecovery.
  routes.get('/recovery/config', (c) => {
    const cfg = c.var.config.recovery;
    if (!cfg) return fail(c, 'recovery_unavailable');
    return c.json<RecoveryConfigResponse>({ siteKey: cfg.turnstileSiteKey });
  });

  routes.post('/recovery', async (c) => {
    const body = RecoveryRequestSchema.safeParse(await readJson(c));
    if (!body.success) return invalidBody(c);
    const res = await serviceFor(c).recover({
      ...body.data,
      ip: clientIp(c),
      client: clientInfo(c),
    });
    if (!res.ok) return fail(c, res.error);
    setRecoveryCookie(c, res.value.grantId);
    return c.json({ ok: true });
  });

  routes.post('/recovery/passkey/options', async (c) => {
    const res = await serviceFor(c).recoveryPasskeyOptions({
      grantId: getCookie(c, RECOVERY_COOKIE),
      rp: relyingParty(c),
    });
    return res.ok ? c.json<PasskeyOptionsResponse>(res.value) : fail(c, res.error);
  });

  routes.post('/recovery/passkey/verify', async (c) => {
    const body = AddPasskeyVerifyRequestSchema.safeParse(await readJson(c));
    if (!body.success) return invalidBody(c);
    const res = await serviceFor(c).recoveryPasskeyVerify({
      grantId: getCookie(c, RECOVERY_COOKIE),
      rp: relyingParty(c),
      response: body.data.response,
      client: clientInfo(c),
    });
    if (!res.ok) return fail(c, res.error);
    clearRecoveryCookie(c);
    setSessionCookie(c, res.value.sessionId);
    return c.json({ ok: true });
  });

  // Công khai để cookie hỏng hay hết hạn vẫn xoá được; chỉ thu hồi khi cookie còn hiệu lực.
  routes.post('/logout', async (c) => {
    await serviceFor(c).logout(getCookie(c, SESSION_COOKIE));
    clearSessionCookie(c);
    // Máy dùng chung: đăng xuất bỏ luôn phiên khôi phục còn dở trên trình duyệt này.
    clearRecoveryCookie(c);
    return c.body(null, 204);
  });

  return routes;
}

/** `/api/account/*`: cần phiên (require-session gắn `session`), rate limit chung 100/phút. */
export function accountRoutes({ serviceFor }: AuthRouteDeps): Hono<AppEnv> {
  const routes = new Hono<AppEnv>();
  routes.use('*', limitBody);

  const mine = (c: Ctx) => {
    const session: Session | undefined = c.get('session');
    // require-session chạy trước mọi route này; thiếu phiên ở đây là lỗi lập trình.
    if (!session) throw new Error('accountRoutes chạy mà không có phiên');
    return serviceFor(c).forSession(session);
  };

  routes.get('/me', async (c) => {
    const res = await mine(c).me();
    // Người dùng đã bị xoá nhưng phiên còn: coi như chưa đăng nhập.
    if (!res.ok) return apiError(c, 401, 'unauthorized', 'Cần đăng nhập');
    return c.json<MeResponse>(res.value);
  });

  routes.get('/passkeys', async (c) => {
    const res = await mine(c).listPasskeys();
    return res.ok ? c.json<PasskeyListResponse>({ passkeys: res.value }) : fail(c, res.error);
  });

  // Xác minh passkey lại trước thao tác nhạy cảm (T07): challenge gắn phiên và mục đích.
  routes.post('/reauth/options', async (c) => {
    const body = ReauthOptionsRequestSchema.safeParse(await readJson(c));
    if (!body.success) return invalidBody(c);
    return c.json<PasskeyOptionsResponse>(
      await mine(c).reauthOptions(relyingParty(c), body.data.purpose),
    );
  });

  routes.get('/recovery-codes', async (c) => {
    return c.json<RecoveryStatusResponse>(await mine(c).recoveryStatus());
  });

  // Mã thô chỉ trả ở đây, một lần; `/api/*` mặc định `no-store`.
  routes.post('/recovery-codes', async (c) => {
    const body = ReauthRequestSchema.safeParse(await readJson(c));
    if (!body.success) return invalidBody(c);
    const res = await mine(c).replaceRecoveryCodes(relyingParty(c), body.data.reauth);
    return res.ok ? c.json<RecoveryCodesResponse>({ codes: res.value }, 201) : fail(c, res.error);
  });

  routes.post('/passkeys/options', async (c) => {
    const body = ReauthRequestSchema.safeParse(await readJson(c));
    if (!body.success) return invalidBody(c);
    const res = await mine(c).addPasskeyOptions(relyingParty(c), body.data.reauth);
    return res.ok ? c.json<PasskeyOptionsResponse>(res.value) : fail(c, res.error);
  });

  routes.post('/passkeys/verify', async (c) => {
    const body = AddPasskeyVerifyRequestSchema.safeParse(await readJson(c));
    if (!body.success) return invalidBody(c);
    const res = await mine(c).addPasskeyVerify({
      rp: relyingParty(c),
      response: body.data.response,
      client: clientInfo(c),
    });
    return res.ok ? c.json(res.value, 201) : fail(c, res.error);
  });

  routes.delete('/passkeys/:id', async (c) => {
    const id = c.req.param('id');
    if (!/^[A-Za-z0-9-]{1,64}$/.test(id)) return fail(c, 'not_found');
    const body = ReauthRequestSchema.safeParse(await readJson(c));
    if (!body.success) return invalidBody(c);
    const res = await mine(c).removePasskey(id, relyingParty(c), body.data.reauth);
    return res.ok ? c.body(null, 204) : fail(c, res.error);
  });

  routes.get('/sessions', async (c) => {
    return c.json<SessionListResponse>({ sessions: await mine(c).listSessions() });
  });

  routes.get('/login-log', async (c) => {
    return c.json<LoginLogResponse>(await mine(c).listLoginLog());
  });

  routes.post('/sessions/revoke-others', async (c) => {
    return c.json({ revoked: await mine(c).revokeOtherSessions() });
  });

  routes.post('/sessions/:id/revoke', async (c) => {
    const id = c.req.param('id');
    if (!/^[0-9a-f]{64}$/.test(id)) return fail(c, 'not_found');
    const res = await mine(c).revokeSession(id);
    if (!res.ok) return fail(c, res.error);
    // Tự thu hồi phiên đang dùng thì xoá luôn cookie, như đăng xuất.
    if (id === c.get('session')?.idHash) clearSessionCookie(c);
    return c.body(null, 204);
  });

  return routes;
}
