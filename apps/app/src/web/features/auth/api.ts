import {
  ApiErrorSchema,
  LoginLogResponseSchema,
  MeResponseSchema,
  PasskeyListResponseSchema,
  PasskeyOptionsResponseSchema,
  SessionListResponseSchema,
  err,
  ok,
  type LoginLogResponse,
  type MeResponse,
  type PasskeyDto,
  type Result,
  type SessionDto,
} from '@run-planner/contracts';
import {
  startAuthentication,
  startRegistration,
  type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON,
} from '@simplewebauthn/browser';

/** Lỗi gọi API, đã gom về mã ngắn để màn hình chọn câu hiển thị. */
export interface ApiFailure {
  readonly status: number;
  /** Mã lỗi của server, hoặc `cancelled` (người dùng huỷ passkey), `network`, `bad_response`. */
  readonly code: string;
  readonly message: string;
}

const failure = (status: number, code: string, message: string): ApiFailure => ({
  status,
  code,
  message,
});

async function call(
  method: string,
  path: string,
  body?: unknown,
): Promise<Result<Response, ApiFailure>> {
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      credentials: 'same-origin',
      headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    return err(failure(0, 'network', 'Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.'));
  }
  if (res.ok) return ok(res);
  const parsed = ApiErrorSchema.safeParse(await res.json().catch(() => null));
  return err(
    parsed.success
      ? failure(res.status, parsed.data.error.code, parsed.data.error.message)
      : failure(res.status, 'bad_response', 'Lỗi máy chủ. Thử lại sau.'),
  );
}

/** Schema Zod của contracts (chỉ cần `safeParse`). */
interface Parser<T> {
  safeParse(data: unknown): { success: true; data: T } | { success: false };
}

async function callJson<T>(
  schema: Parser<T>,
  method: string,
  path: string,
  body?: unknown,
): Promise<Result<T, ApiFailure>> {
  const res = await call(method, path, body);
  if (!res.ok) return res;
  const parsed = schema.safeParse(await res.value.json().catch(() => null));
  return parsed.success
    ? ok(parsed.data)
    : err(failure(res.value.status, 'bad_response', 'Lỗi máy chủ. Thử lại sau.'));
}

/** Người dùng huỷ hộp thoại Face ID, hết giờ, hoặc trình duyệt từ chối. */
const cancelled = () => failure(0, 'cancelled', 'Passkey không khớp hoặc đã bị huỷ. Thử lại.');

async function register(options: Record<string, unknown>) {
  try {
    return ok(
      await startRegistration({
        optionsJSON: options as unknown as PublicKeyCredentialCreationOptionsJSON,
      }),
    );
  } catch {
    return err(cancelled());
  }
}

export const authApi = {
  me: () => callJson(MeResponseSchema, 'GET', '/api/account/me'),

  async signIn(): Promise<Result<void, ApiFailure>> {
    const opts = await callJson(PasskeyOptionsResponseSchema, 'POST', '/api/auth/login/options');
    if (!opts.ok) return opts;
    let response;
    try {
      response = await startAuthentication({
        optionsJSON: opts.value.options as unknown as PublicKeyCredentialRequestOptionsJSON,
      });
    } catch {
      return err(cancelled());
    }
    const res = await call('POST', '/api/auth/login/verify', { response });
    return res.ok ? ok(undefined) : res;
  },

  async setup(setupToken: string, displayName: string): Promise<Result<void, ApiFailure>> {
    const opts = await callJson(PasskeyOptionsResponseSchema, 'POST', '/api/auth/setup/options', {
      setupToken,
      displayName,
    });
    if (!opts.ok) return opts;
    const response = await register(opts.value.options);
    if (!response.ok) return response;
    const res = await call('POST', '/api/auth/setup/verify', {
      setupToken,
      displayName,
      response: response.value,
    });
    return res.ok ? ok(undefined) : res;
  },

  /** Thành công cả khi phiên đã hết (401): máy chủ không còn coi máy này là đăng nhập. */
  async signOut(): Promise<Result<void, ApiFailure>> {
    const res = await call('POST', '/api/auth/logout');
    return res.ok || res.error.status === 401 ? ok(undefined) : res;
  },

  async listPasskeys(): Promise<Result<PasskeyDto[], ApiFailure>> {
    const res = await callJson(PasskeyListResponseSchema, 'GET', '/api/account/passkeys');
    return res.ok ? ok(res.value.passkeys) : res;
  },

  async addPasskey(): Promise<Result<void, ApiFailure>> {
    const opts = await callJson(
      PasskeyOptionsResponseSchema,
      'POST',
      '/api/account/passkeys/options',
    );
    if (!opts.ok) return opts;
    const response = await register(opts.value.options);
    if (!response.ok) return response;
    const res = await call('POST', '/api/account/passkeys/verify', { response: response.value });
    return res.ok ? ok(undefined) : res;
  },

  async removePasskey(id: string): Promise<Result<void, ApiFailure>> {
    const res = await call('DELETE', `/api/account/passkeys/${encodeURIComponent(id)}`);
    return res.ok ? ok(undefined) : res;
  },

  async listSessions(): Promise<Result<SessionDto[], ApiFailure>> {
    const res = await callJson(SessionListResponseSchema, 'GET', '/api/account/sessions');
    return res.ok ? ok(res.value.sessions) : res;
  },

  async listLoginLog(): Promise<Result<LoginLogResponse['entries'], ApiFailure>> {
    const res = await callJson(LoginLogResponseSchema, 'GET', '/api/account/login-log');
    return res.ok ? ok(res.value.entries) : res;
  },

  async revokeSession(id: string): Promise<Result<void, ApiFailure>> {
    const res = await call('POST', `/api/account/sessions/${encodeURIComponent(id)}/revoke`);
    return res.ok ? ok(undefined) : res;
  },

  async revokeOtherSessions(): Promise<Result<void, ApiFailure>> {
    const res = await call('POST', '/api/account/sessions/revoke-others');
    return res.ok ? ok(undefined) : res;
  },
};

export type { MeResponse };
