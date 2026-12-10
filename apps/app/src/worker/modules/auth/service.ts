import {
  err,
  ok,
  type AuthenticationResponse,
  type ChallengePurpose,
  type CredentialRecord,
  type LoginLogResponse,
  type MeResponse,
  type PasskeyDto,
  type RegistrationResponse,
  type Result,
  type SessionDto,
} from '@run-planner/contracts';
import type { Session } from '../../lib/session';
import { base64url, secretEquals, sha256Hex } from './crypto';
import {
  CHALLENGE_BYTES,
  CHALLENGE_TTL_MS,
  RECENT_LOGIN_LIMIT,
  SESSION_ID_BYTES,
  SESSION_TTL_MS,
} from './policy';
import type {
  AuthStore,
  ChallengeCheck,
  Clock,
  PasskeyCeremony,
  RandomSource,
  RelyingParty,
} from './ports';

/**
 * Lỗi nghiệp vụ của đăng nhập. Route đổi sang mã HTTP; thông báo không phân biệt "không có
 * passkey" với "chữ ký sai" để không lộ passkey nào tồn tại.
 */
export type AuthError =
  | 'setup_disabled'
  | 'setup_token_invalid'
  | 'setup_closed'
  | 'passkey_invalid'
  | 'passkey_exists'
  | 'last_passkey'
  | 'not_found';

export interface AuthServiceDeps {
  readonly store: AuthStore;
  readonly ceremony: PasskeyCeremony;
  readonly clock: Clock;
  readonly random: RandomSource;
  readonly newId: () => string;
  /** `SETUP_TOKEN`; không đặt thì thiết lập lần đầu bị tắt. */
  readonly setupToken: string | undefined;
}

/** Thông tin về thiết bị của request, chỉ để hiển thị và ghi nhật ký (không có IP). */
export interface ClientInfo {
  readonly deviceLabel: string | null;
  readonly country: string | null;
}

/** Phiên vừa cấp: `sessionId` là giá trị cookie (chỉ trả về một lần, không lưu). */
export interface IssuedSession {
  readonly sessionId: string;
  readonly expiresAt: string;
}

type Options = { readonly options: Record<string, unknown> };

const toPasskeyDto = (c: CredentialRecord): PasskeyDto => ({
  id: c.id,
  deviceLabel: c.deviceLabel,
  backedUp: c.backedUp,
  createdAt: c.createdAt,
  lastUsedAt: c.lastUsedAt,
});

export function createAuthService(deps: AuthServiceDeps) {
  const { store, ceremony, clock, random } = deps;
  const isoIn = (ms: number) => new Date(clock.nowMs() + ms).toISOString();

  async function newChallenge(purpose: ChallengePurpose, userId: string | null) {
    const bytes = random.bytes(CHALLENGE_BYTES);
    const challenge = base64url(bytes);
    await store.lookup.createChallenge({
      challenge,
      purpose,
      userId,
      expiresAt: isoIn(CHALLENGE_TTL_MS),
    });
    return bytes;
  }

  /** Challenge chỉ dùng được một lần, đúng mục đích (và đúng người với `add`). */
  function consume(
    purpose: ChallengePurpose,
    userId?: string,
  ): { check: ChallengeCheck; owner: () => string | null } {
    let owner: string | null = null;
    return {
      check: async (challenge) => {
        const res = await store.lookup.consumeChallenge({ challenge, purpose, userId });
        if (res.ok) owner = res.value.userId;
        return res.ok;
      },
      owner: () => owner,
    };
  }

  async function newSessionId() {
    const sessionId = base64url(random.bytes(SESSION_ID_BYTES));
    return { sessionId, idHash: await sha256Hex(sessionId), expiresAt: isoIn(SESSION_TTL_MS) };
  }

  /** Kiểm `SETUP_TOKEN` (thời gian hằng) và thiết lập còn mở (chưa có người dùng). */
  async function checkSetup(setupToken: string): Promise<Result<void, AuthError>> {
    if (deps.setupToken === undefined) return err('setup_disabled');
    if (!(await secretEquals(setupToken, deps.setupToken))) return err('setup_token_invalid');
    if (await store.lookup.hasUsers()) return err('setup_closed');
    return ok(undefined);
  }

  return {
    async setupOptions(input: {
      rp: RelyingParty;
      setupToken: string;
      displayName: string;
    }): Promise<Result<Options, AuthError>> {
      const allowed = await checkSetup(input.setupToken);
      if (!allowed.ok) return allowed;
      // Id của người dùng sắp tạo = WebAuthn user handle; giữ trong challenge tới bước xác minh.
      const userHandle = deps.newId();
      const challenge = await newChallenge('setup', userHandle);
      const { options } = await ceremony.registrationOptions({
        rp: input.rp,
        userHandle,
        userName: input.displayName,
        challenge,
        exclude: [],
      });
      return ok({ options });
    },

    async setupVerify(input: {
      rp: RelyingParty;
      setupToken: string;
      displayName: string;
      response: RegistrationResponse;
      client: ClientInfo;
    }): Promise<Result<IssuedSession, AuthError>> {
      const allowed = await checkSetup(input.setupToken);
      if (!allowed.ok) return allowed;
      const challenge = consume('setup');
      const verified = await ceremony.verifyRegistration({
        rp: input.rp,
        response: input.response,
        checkChallenge: challenge.check,
      });
      const userId = challenge.owner();
      if (!verified.ok || userId === null) return err('passkey_invalid');
      const session = await newSessionId();
      const created = await store.lookup.bootstrapFirstUser({
        userId,
        displayName: input.displayName,
        credential: { ...verified.value, deviceLabel: input.client.deviceLabel },
        session: {
          idHash: session.idHash,
          expiresAt: session.expiresAt,
          deviceLabel: input.client.deviceLabel,
        },
      });
      // Request thiết lập khác đã tạo người dùng trước (hai request song song).
      if (!created.ok) return err('setup_closed');
      await store.lookup.logLoginAttempt({
        userId,
        method: 'passkey',
        result: 'ok',
        deviceLabel: input.client.deviceLabel,
        country: input.client.country,
      });
      return ok({ sessionId: session.sessionId, expiresAt: session.expiresAt });
    },

    async loginOptions(rp: RelyingParty): Promise<Options> {
      const challenge = await newChallenge('login', null);
      const { options } = await ceremony.authenticationOptions({ rp, challenge });
      return { options };
    },

    async loginVerify(input: {
      rp: RelyingParty;
      response: AuthenticationResponse;
      client: ClientInfo;
    }): Promise<Result<IssuedSession, AuthError>> {
      const fail = async (userId: string | null): Promise<Result<IssuedSession, AuthError>> => {
        await store.lookup.logLoginAttempt({
          userId,
          method: 'passkey',
          result: 'fail',
          deviceLabel: input.client.deviceLabel,
          country: input.client.country,
        });
        return err('passkey_invalid');
      };

      const found = await store.lookup.findCredential(input.response.id);
      if (!found.ok || found.value === null) return fail(null);
      const passkey = found.value;
      const verified = await ceremony.verifyAuthentication({
        rp: input.rp,
        response: input.response,
        checkChallenge: consume('login').check,
        passkey,
        userHandle: passkey.userId,
      });
      if (!verified.ok) return fail(passkey.userId);

      const mine = store.forUser(passkey.userId);
      // Passkey bị xoá ở máy khác giữa lúc tra và lúc ghi: không cấp phiên cho passkey đã xoá.
      if (!(await mine.credentials.recordUse(passkey.id, verified.value.signCount)).ok)
        return fail(passkey.userId);
      const session = await newSessionId();
      await mine.sessions.create({
        idHash: session.idHash,
        expiresAt: session.expiresAt,
        deviceLabel: input.client.deviceLabel,
      });
      await store.lookup.logLoginAttempt({
        userId: passkey.userId,
        method: 'passkey',
        result: 'ok',
        deviceLabel: input.client.deviceLabel,
        country: input.client.country,
      });
      return ok({ sessionId: session.sessionId, expiresAt: session.expiresAt });
    },

    /** Đăng xuất: thu hồi phiên của cookie (nếu còn hiệu lực). Luôn thành công. */
    async logout(rawSessionId: string | undefined): Promise<void> {
      if (rawSessionId === undefined) return;
      const idHash = await sha256Hex(rawSessionId);
      const active = await store.lookup.findActiveSession(idHash);
      if (active) await store.forUser(active.userId).sessions.revoke(idHash);
    },

    /** Phiên thêm vào service cho các thao tác của người đã đăng nhập. */
    forSession(session: Session) {
      const mine = store.forUser(session.userId);
      return {
        async me(): Promise<Result<MeResponse, AuthError>> {
          const user = await mine.getUser();
          if (!user) return err('not_found');
          return ok({ user: { id: user.id, displayName: user.displayName } });
        },

        async addPasskeyOptions(rp: RelyingParty): Promise<Result<Options, AuthError>> {
          const user = await mine.getUser();
          const existing = await mine.credentials.list();
          if (!user || !existing.ok) return err('not_found');
          const challenge = await newChallenge('add', session.userId);
          const { options } = await ceremony.registrationOptions({
            rp,
            userHandle: user.id,
            userName: user.displayName,
            challenge,
            // Không đăng ký lại trên authenticator đã có passkey của người này.
            exclude: existing.value,
          });
          return ok({ options });
        },

        async addPasskeyVerify(input: {
          rp: RelyingParty;
          response: RegistrationResponse;
          client: ClientInfo;
        }): Promise<Result<PasskeyDto, AuthError>> {
          const verified = await ceremony.verifyRegistration({
            rp: input.rp,
            response: input.response,
            checkChallenge: consume('add', session.userId).check,
          });
          if (!verified.ok) return err('passkey_invalid');
          const added = await mine.credentials.add({
            ...verified.value,
            deviceLabel: input.client.deviceLabel,
          });
          if (!added.ok) return err(added.error === 'conflict' ? 'passkey_exists' : 'not_found');
          return ok(toPasskeyDto(added.value));
        },

        async listPasskeys(): Promise<Result<PasskeyDto[], AuthError>> {
          const list = await mine.credentials.list();
          return list.ok ? ok(list.value.map(toPasskeyDto)) : err('not_found');
        },

        async removePasskey(id: string): Promise<Result<void, AuthError>> {
          const res = await mine.credentials.removeUnlessLast(id);
          if (res.ok) return ok(undefined);
          return err(res.error === 'conflict' ? 'last_passkey' : 'not_found');
        },

        async listSessions(): Promise<SessionDto[]> {
          const list = await mine.sessions.listActive();
          return list.map((s) => ({
            id: s.idHash,
            deviceLabel: s.deviceLabel,
            createdAt: s.createdAt,
            lastSeenAt: s.lastSeenAt,
            expiresAt: s.expiresAt,
            current: s.idHash === session.idHash,
          }));
        },

        async listLoginLog(): Promise<LoginLogResponse> {
          const rows = await mine.loginLog.recent(RECENT_LOGIN_LIMIT);
          return {
            entries: rows.map(({ id, at, method, result, deviceLabel, country }) => ({
              id,
              at,
              method,
              result,
              deviceLabel,
              country,
            })),
          };
        },

        async revokeSession(idHash: string): Promise<Result<void, AuthError>> {
          const res = await mine.sessions.revoke(idHash);
          return res.ok ? ok(undefined) : err('not_found');
        },

        async revokeOtherSessions(): Promise<number> {
          return mine.sessions.revokeOthers(session.idHash);
        },
      };
    },

    /** CHỈ cho endpoint test-only: tạo người dùng không passkey. */
    async createUserForTest(displayName: string) {
      return store.lookup.createUser(displayName);
    },

    /** CHỈ cho endpoint test-only: cấp phiên cho người dùng có sẵn (e2e WebKit không có passkey ảo). */
    async issueSessionForTest(userId: string, client: ClientInfo): Promise<IssuedSession> {
      const session = await newSessionId();
      await store.forUser(userId).sessions.create({
        idHash: session.idHash,
        expiresAt: session.expiresAt,
        deviceLabel: client.deviceLabel,
      });
      return { sessionId: session.sessionId, expiresAt: session.expiresAt };
    },
  };
}

export type AuthService = ReturnType<typeof createAuthService>;
