import {
  AddPasskeyVerifyRequestSchema,
  LoginVerifyRequestSchema,
  SetupOptionsRequestSchema,
  SetupVerifyRequestSchema,
  type LoginLogResponse,
  type MeResponse,
  type PasskeyListResponse,
  type PasskeyOptionsResponse,
  type SessionListResponse,
} from '@run-planner/contracts';
import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { getCookie } from 'hono/cookie';
import type { AppEnv } from '../../lib/app-env';
import { apiError } from '../../lib/errors';
import { SESSION_COOKIE, type Session } from '../../lib/session';
import { clearSessionCookie, setSessionCookie } from './cookie';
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

const ERRORS: Record<AuthError, { status: 400 | 403 | 404 | 409; message: string }> = {
  setup_disabled: { status: 404, message: 'Không tìm thấy' },
  setup_token_invalid: { status: 403, message: 'Mã thiết lập không đúng.' },
  setup_closed: { status: 409, message: 'App đã được thiết lập. Hãy đăng nhập bằng passkey.' },
  passkey_invalid: { status: 400, message: 'Passkey không khớp hoặc đã bị huỷ. Thử lại.' },
  passkey_exists: { status: 409, message: 'Passkey này đã có trong tài khoản.' },
  last_passkey: { status: 409, message: 'Không xoá được passkey cuối cùng.' },
  not_found: { status: 404, message: 'Không tìm thấy' },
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

/** Đọc JSON; hỏng thì `undefined` để Zod báo lỗi như body sai. */
const readJson = (c: Ctx): Promise<unknown> => c.req.json<unknown>().catch(() => undefined);

const limitBody = bodyLimit({
  maxSize: AUTH_BODY_LIMIT_BYTES,
  onError: (c) => apiError(c, 413, 'payload_too_large', 'Dữ liệu quá lớn'),
});

/**
 * `/api/auth/*`: công khai (allowlist trong require-session), rate limit 10/phút theo IP.
 * Thiết lập lần đầu bằng `SETUP_TOKEN`, đăng nhập bằng passkey, đăng xuất.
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

  // Công khai để cookie hỏng hay hết hạn vẫn xoá được; chỉ thu hồi khi cookie còn hiệu lực.
  routes.post('/logout', async (c) => {
    await serviceFor(c).logout(getCookie(c, SESSION_COOKIE));
    clearSessionCookie(c);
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

  routes.post('/passkeys/options', async (c) => {
    const res = await mine(c).addPasskeyOptions(relyingParty(c));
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
    const res = await mine(c).removePasskey(id);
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
