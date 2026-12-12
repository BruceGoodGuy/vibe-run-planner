import {
  ApiErrorSchema,
  LoginLogResponseSchema,
  MeResponseSchema,
  PasskeyListResponseSchema,
  PasskeyOptionsResponseSchema,
  RecoveryCodesResponseSchema,
  RecoveryConfigResponseSchema,
  RecoveryStatusResponseSchema,
  SessionListResponseSchema,
  err,
  ok,
  type LoginLogResponse,
  type ReauthPurpose,
  type RecoveryStatusResponse,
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

const networkFailure = () =>
  failure(0, 'network', 'Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.');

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
    return err(networkFailure());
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
  let responseBody: unknown;
  try {
    responseBody = await res.value.json();
  } catch (error) {
    if (!(error instanceof SyntaxError)) return err(networkFailure());
  }
  const parsed = schema.safeParse(responseBody);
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

async function authenticate(options: Record<string, unknown>) {
  try {
    return ok(
      await startAuthentication({
        optionsJSON: options as unknown as PublicKeyCredentialRequestOptionsJSON,
      }),
    );
  } catch {
    return err(cancelled());
  }
}

/** Xác minh passkey lại (Face ID) cho đúng một thao tác nhạy cảm; trả body `{ reauth }`. */
async function reauth(purpose: ReauthPurpose) {
  const opts = await callJson(PasskeyOptionsResponseSchema, 'POST', '/api/account/reauth/options', {
    purpose,
  });
  if (!opts.ok) return opts;
  const response = await authenticate(opts.value.options);
  return response.ok ? ok({ reauth: response.value }) : response;
}

export const authApi = {
  me: () => callJson(MeResponseSchema, 'GET', '/api/account/me'),

  async signIn(): Promise<Result<void, ApiFailure>> {
    const opts = await callJson(PasskeyOptionsResponseSchema, 'POST', '/api/auth/login/options');
    if (!opts.ok) return opts;
    const response = await authenticate(opts.value.options);
    if (!response.ok) return response;
    const res = await call('POST', '/api/auth/login/verify', { response: response.value });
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

  /** Hai lần Face ID: xác minh lại bằng passkey đang có, rồi tạo passkey mới. */
  async addPasskey(): Promise<Result<void, ApiFailure>> {
    const proof = await reauth('add_passkey');
    if (!proof.ok) return proof;
    const opts = await callJson(
      PasskeyOptionsResponseSchema,
      'POST',
      '/api/account/passkeys/options',
      proof.value,
    );
    if (!opts.ok) return opts;
    const response = await register(opts.value.options);
    if (!response.ok) return response;
    const res = await call('POST', '/api/account/passkeys/verify', { response: response.value });
    return res.ok ? ok(undefined) : res;
  },

  async removePasskey(id: string): Promise<Result<void, ApiFailure>> {
    const proof = await reauth('remove_passkey');
    if (!proof.ok) return proof;
    const res = await call(
      'DELETE',
      `/api/account/passkeys/${encodeURIComponent(id)}`,
      proof.value,
    );
    return res.ok ? ok(undefined) : res;
  },

  async listSessions(): Promise<Result<SessionDto[], ApiFailure>> {
    const res = await callJson(SessionListResponseSchema, 'GET', '/api/account/sessions');
    return res.ok ? ok(res.value.sessions) : res;
  },

  listLoginLog: (): Promise<Result<LoginLogResponse, ApiFailure>> =>
    callJson(LoginLogResponseSchema, 'GET', '/api/account/login-log'),

  async recoveryStatus(): Promise<Result<RecoveryStatusResponse['summary'], ApiFailure>> {
    const res = await callJson(RecoveryStatusResponseSchema, 'GET', '/api/account/recovery-codes');
    return res.ok ? ok(res.value.summary) : res;
  },

  /** Xác minh lại rồi tạo bộ 10 mã mới. Mã thô chỉ có trong kết quả này. */
  async newRecoveryCodes(): Promise<Result<string[], ApiFailure>> {
    const proof = await reauth('replace_recovery');
    if (!proof.ok) return proof;
    const res = await callJson(
      RecoveryCodesResponseSchema,
      'POST',
      '/api/account/recovery-codes',
      proof.value,
    );
    if (res.ok) return ok(res.value.codes);
    if (res.error.code !== 'network') return res;
    return err({
      ...res.error,
      message:
        'Mất kết nối khi tạo mã. Bộ mã cũ có thể đã hết hiệu lực. Hãy tạo lại để có bộ mã chắc chắn dùng được.',
    });
  },

  async recoveryConfig(): Promise<Result<string, ApiFailure>> {
    const res = await callJson(RecoveryConfigResponseSchema, 'GET', '/api/auth/recovery/config');
    return res.ok ? ok(res.value.siteKey) : res;
  },

  /** Đăng nhập bằng mã khôi phục; thành công thì có phiên khôi phục 5 phút để tạo passkey. */
  async recover(code: string, turnstileToken: string): Promise<Result<void, ApiFailure>> {
    const res = await call('POST', '/api/auth/recovery', { code, turnstileToken });
    return res.ok ? ok(undefined) : res;
  },

  /** Tạo passkey cho thiết bị này trong phiên khôi phục; xong thì đã đăng nhập. */
  async recoveryPasskey(): Promise<Result<void, ApiFailure>> {
    const opts = await callJson(
      PasskeyOptionsResponseSchema,
      'POST',
      '/api/auth/recovery/passkey/options',
    );
    if (!opts.ok) return opts;
    const response = await register(opts.value.options);
    if (!response.ok) return response;
    const res = await call('POST', '/api/auth/recovery/passkey/verify', {
      response: response.value,
    });
    return res.ok ? ok(undefined) : res;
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
