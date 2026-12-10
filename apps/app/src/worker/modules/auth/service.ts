import {
  err,
  ok,
  SessionCookieValueSchema,
  type AccountChallengePurpose,
  type AuthenticationResponse,
  type ChallengePurpose,
  type CredentialRecord,
  type LoginLogResponse,
  type MeResponse,
  type PasskeyDto,
  type ReauthPurpose,
  type RecoveryStatusResponse,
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
  RECOVERY_ATTEMPT_MS,
  RECOVERY_GRANT_TTL_MS,
  RECOVERY_LOCK_MS,
  RECOVERY_MAX_FAILS,
  RECOVERY_WINDOW_MS,
  SESSION_ID_BYTES,
  SESSION_TTL_MS,
} from './policy';
import type {
  AuthStore,
  ChallengeCheck,
  Clock,
  Mailer,
  PasskeyCeremony,
  RandomSource,
  RelyingParty,
  TurnstileVerifier,
} from './ports';
import { formatRecoveryCode, newRecoveryCodeSet, parseRecoveryCode } from './recovery-code';
import { hashRecoveryCode, matchesRecoveryCode, timingDummyCode } from './recovery-hash';
import { normalizeIp, recoveryIpKey } from './recovery-ip';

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
  | 'not_found'
  /** Xác minh passkey lại không qua (thao tác nhạy cảm, T07). */
  | 'reauth_failed'
  /** Thiếu cấu hình Turnstile hoặc khoá băm IP: luồng khôi phục tắt. */
  | 'recovery_unavailable'
  | 'turnstile_failed'
  | 'turnstile_unavailable'
  /** Mã sai, đã dùng hoặc không tồn tại: một thông báo chung. */
  | 'recovery_invalid'
  | 'recovery_locked'
  | 'recovery_busy'
  /** Phiên khôi phục hết hạn hoặc đã dùng. */
  | 'recovery_expired';

export interface AuthServiceDeps {
  readonly store: AuthStore;
  readonly ceremony: PasskeyCeremony;
  readonly clock: Clock;
  readonly random: RandomSource;
  readonly newId: () => string;
  /** `SETUP_TOKEN`; không đặt thì thiết lập lần đầu bị tắt. */
  readonly setupToken: string | undefined;
  /** Luồng mã khôi phục (T07); `null` khi thiếu cấu hình thì luồng tắt. */
  readonly recovery: RecoveryDeps | null;
  readonly mailer: Mailer;
}

export interface RecoveryDeps {
  readonly turnstile: TurnstileVerifier;
  /** `IP_HASH_KEY`: khoá HMAC băm IP cho hạn mức. */
  readonly ipHashKey: string;
}

/** Phiên khôi phục vừa cấp: `grantId` là giá trị cookie `__Host-recovery` (chỉ trả một lần). */
export interface IssuedGrant {
  readonly grantId: string;
  readonly expiresAt: string;
}

const RECOVERY_LIMITS = {
  maxFails: RECOVERY_MAX_FAILS,
  windowMs: RECOVERY_WINDOW_MS,
  lockMs: RECOVERY_LOCK_MS,
  attemptMs: RECOVERY_ATTEMPT_MS,
} as const;

type AccountOwner = { session: string } | { recovery: string };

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

  /** Challenge gắn đúng một phiên (thường hoặc khôi phục), cho xác minh lại và đăng ký passkey. */
  async function newAccountChallenge(
    purpose: AccountChallengePurpose,
    userId: string,
    owner: AccountOwner,
  ) {
    const bytes = random.bytes(CHALLENGE_BYTES);
    await store.lookup.recovery.createAccountChallenge({
      challenge: base64url(bytes),
      purpose,
      userId,
      owner,
      expiresAt: isoIn(CHALLENGE_TTL_MS),
    });
    return bytes;
  }

  const consumeAccount =
    (purpose: AccountChallengePurpose, userId: string, owner: AccountOwner): ChallengeCheck =>
    async (challenge) =>
      (await store.lookup.recovery.consumeAccountChallenge({ challenge, purpose, userId, owner }))
        .ok;

  /** Phiên khôi phục còn hạn của cookie; sai định dạng thì không chạm DB. */
  async function activeGrant(grantId: string | undefined) {
    if (!SessionCookieValueSchema.safeParse(grantId).success || grantId === undefined) return null;
    const idHash = await sha256Hex(grantId);
    const grant = await store.lookup.recovery.findActiveGrant(idHash);
    return grant ? { idHash, userId: grant.userId } : null;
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

    /**
     * Đăng nhập bằng mã khôi phục (T07, thứ tự theo schema bản 2): IP hợp lệ → Turnstile →
     * giữ chỗ nguyên tử theo IP → tra (bộ, vị trí) → PBKDF2 đúng một lần → cấp phiên khôi phục hoặc
     * đếm lần sai. Mọi lỗi về mã dùng chung một thông báo.
     */
    async recover(input: {
      code: string;
      turnstileToken: string;
      ip: string | null;
      client: ClientInfo;
    }): Promise<Result<IssuedGrant, AuthError>> {
      const cfg = deps.recovery;
      if (!cfg) return err('recovery_unavailable');
      const ip = input.ip === null ? null : normalizeIp(input.ip);
      if (ip === null || input.ip === null) return err('turnstile_failed');
      const human = await cfg.turnstile.verify(input.turnstileToken, input.ip);
      if (!human.ok) {
        return err(human.error === 'denied' ? 'turnstile_failed' : 'turnstile_unavailable');
      }

      const r = store.lookup.recovery;
      const ipKey = await recoveryIpKey(ip, cfg.ipHashKey);
      const attemptId = deps.newId();
      const parsed = parseRecoveryCode(input.code);
      const log = (userId: string | null, result: 'fail' | 'locked') =>
        store.lookup.logLoginAttempt({
          userId,
          method: 'recovery',
          result,
          deviceLabel: input.client.deviceLabel,
          country: input.client.country,
        });

      const notifyRecoveryUse = async (userId: string): Promise<void> => {
        try {
          const mail = await deps.mailer.notifyRecovery();
          if (mail.ok) return;
        } catch {
          // Coi như gửi lỗi, ghi sự kiện bên dưới.
        }
        try {
          await store.forUser(userId).securityEvents.record('email_failed');
        } catch {
          // Không ghi được cảnh báo thì vẫn cho khôi phục; người dùng đã mất mã này.
        }
      };

      const reserved = await r.reserveAttempt(ipKey, attemptId, RECOVERY_LIMITS);
      if (!reserved.ok) {
        if (reserved.error.kind === 'busy') return err('recovery_busy');
        // Ghi lượt bị chặn cho chủ bộ mã (nếu tra được) để hiện "Bị chặn" ở MSecurity.
        const owner = parsed ? await r.findCode(parsed.setId, parsed.slot) : null;
        await log(owner?.userId ?? null, 'locked');
        return err('recovery_locked');
      }

      /** Kiểm mã khi đã giữ chỗ: phiên khôi phục nếu đúng, chủ bộ mã (nếu tra được) nếu sai. */
      const check = async (): Promise<
        Result<{ grant: IssuedGrant; userId: string }, { ownerId: string | null }>
      > => {
        const stored = parsed ? await r.findCode(parsed.setId, parsed.slot) : null;
        // Luôn chạy PBKDF2 đúng một lần (mã giả khi không tra được) để thời gian phản hồi
        // không cho biết bộ mã hay vị trí có tồn tại.
        const match = await matchesRecoveryCode(
          parsed?.secret ?? '',
          stored && parsed ? stored : timingDummyCode,
        );
        if (match && stored && stored.usedAt === null) {
          const grantId = base64url(random.bytes(SESSION_ID_BYTES));
          const expiresAt = isoIn(RECOVERY_GRANT_TTL_MS);
          const redeemed = await r.redeemCode({
            ipKey,
            attemptId,
            codeId: stored.id,
            userId: stored.userId,
            grantIdHash: await sha256Hex(grantId),
            grantExpiresAt: expiresAt,
            client: input.client,
          });
          if (redeemed.ok) return ok({ grant: { grantId, expiresAt }, userId: stored.userId });
        }
        return err({ ownerId: stored?.userId ?? null });
      };

      let outcome: Result<{ grant: IssuedGrant; userId: string }, { ownerId: string | null }>;
      try {
        outcome = await check();
      } catch (e) {
        await r.releaseAttempt(ipKey, attemptId);
        throw e;
      }
      if (outcome.ok) {
        // Mã đã dùng và phiên khôi phục đã ghi: từ đây lỗi email hay lỗi ghi sự kiện không được
        // làm hỏng lượt khôi phục (Penn duyệt: email lỗi vẫn cho khôi phục, MSecurity cảnh báo).
        await notifyRecoveryUse(outcome.value.userId);
        return ok(outcome.value.grant);
      }

      const failed = await r.failAttempt(ipKey, attemptId, RECOVERY_LIMITS);
      // Lượt đã mất chỗ (quá hạn giữ): không ghi thay lượt khác.
      if (!failed.ok) return err('recovery_invalid');
      await log(outcome.error.ownerId, 'fail');
      return err(failed.value.lockedUntil === null ? 'recovery_invalid' : 'recovery_locked');
    },

    /** Options tạo passkey trong phiên khôi phục (challenge gắn với phiên khôi phục). */
    async recoveryPasskeyOptions(input: {
      grantId: string | undefined;
      rp: RelyingParty;
    }): Promise<Result<Options, AuthError>> {
      const grant = await activeGrant(input.grantId);
      if (!grant) return err('recovery_expired');
      const mine = store.forUser(grant.userId);
      const user = await mine.getUser();
      const existing = await mine.credentials.list();
      if (!user || !existing.ok) return err('recovery_expired');
      const challenge = await newAccountChallenge('recover_passkey', grant.userId, {
        recovery: grant.idHash,
      });
      const { options } = await ceremony.registrationOptions({
        rp: input.rp,
        userHandle: user.id,
        userName: user.displayName,
        challenge,
        exclude: existing.value,
      });
      return ok({ options });
    },

    /** Lưu passkey mới, huỷ phiên khôi phục và cấp phiên thường (một batch). */
    async recoveryPasskeyVerify(input: {
      grantId: string | undefined;
      rp: RelyingParty;
      response: RegistrationResponse;
      client: ClientInfo;
    }): Promise<Result<IssuedSession, AuthError>> {
      const grant = await activeGrant(input.grantId);
      if (!grant) return err('recovery_expired');
      const verified = await ceremony.verifyRegistration({
        rp: input.rp,
        response: input.response,
        checkChallenge: consumeAccount('recover_passkey', grant.userId, {
          recovery: grant.idHash,
        }),
      });
      if (!verified.ok) return err('passkey_invalid');
      const session = await newSessionId();
      const done = await store.lookup.recovery.completeRecovery({
        grantIdHash: grant.idHash,
        userId: grant.userId,
        credential: { ...verified.value, deviceLabel: input.client.deviceLabel },
        session: {
          idHash: session.idHash,
          expiresAt: session.expiresAt,
          deviceLabel: input.client.deviceLabel,
        },
      });
      if (!done.ok) return err(done.error === 'conflict' ? 'passkey_exists' : 'recovery_expired');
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
      const thisSession = { session: session.idHash };

      /**
       * Xác minh passkey lại cho đúng thao tác (T07): passkey phải của chính người dùng, challenge
       * phải gắn đúng phiên này và đúng mục đích, dùng một lần.
       */
      async function reauthenticated(
        rp: RelyingParty,
        purpose: ReauthPurpose,
        response: AuthenticationResponse,
      ): Promise<boolean> {
        const found = await store.lookup.findCredential(response.id);
        if (!found.ok || found.value === null || found.value.userId !== session.userId)
          return false;
        const verified = await ceremony.verifyAuthentication({
          rp,
          response,
          checkChallenge: consumeAccount(purpose, session.userId, thisSession),
          passkey: found.value,
          userHandle: session.userId,
        });
        if (!verified.ok) return false;
        return (await mine.credentials.recordUse(found.value.id, verified.value.signCount)).ok;
      }

      return {
        async reauthOptions(rp: RelyingParty, purpose: ReauthPurpose): Promise<Options> {
          const challenge = await newAccountChallenge(purpose, session.userId, thisSession);
          const { options } = await ceremony.authenticationOptions({ rp, challenge });
          return { options };
        },

        async recoveryStatus(): Promise<RecoveryStatusResponse> {
          return { summary: await mine.recoveryCodes.summary() };
        },

        /** Tạo bộ 10 mã mới (bộ cũ hết hiệu lực). Mã thô chỉ trả về đúng lần này. */
        async replaceRecoveryCodes(
          rp: RelyingParty,
          reauth: AuthenticationResponse,
        ): Promise<Result<string[], AuthError>> {
          if (!(await reauthenticated(rp, 'replace_recovery', reauth))) return err('reauth_failed');
          const set = newRecoveryCodeSet(random);
          const rows = await Promise.all(
            set.codes.map(async (c) => ({
              slot: c.slot,
              ...(await hashRecoveryCode(c.secret, random)),
            })),
          );
          await mine.recoveryCodes.replaceSet(set.setId, rows);
          return ok(set.codes.map((c) => formatRecoveryCode(set.setId, c)));
        },

        async me(): Promise<Result<MeResponse, AuthError>> {
          const user = await mine.getUser();
          if (!user) return err('not_found');
          return ok({ user: { id: user.id, displayName: user.displayName } });
        },

        /** Thêm passkey: xác minh lại trước, rồi cấp challenge đăng ký gắn đúng phiên này. */
        async addPasskeyOptions(
          rp: RelyingParty,
          reauth: AuthenticationResponse,
        ): Promise<Result<Options, AuthError>> {
          if (!(await reauthenticated(rp, 'add_passkey', reauth))) return err('reauth_failed');
          const user = await mine.getUser();
          const existing = await mine.credentials.list();
          if (!user || !existing.ok) return err('not_found');
          const challenge = await newAccountChallenge(
            'register_passkey',
            session.userId,
            thisSession,
          );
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
            checkChallenge: consumeAccount('register_passkey', session.userId, thisSession),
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

        async removePasskey(
          id: string,
          rp: RelyingParty,
          reauth: AuthenticationResponse,
        ): Promise<Result<void, AuthError>> {
          if (!(await reauthenticated(rp, 'remove_passkey', reauth))) return err('reauth_failed');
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
          const events = await mine.securityEvents.recent(RECENT_LOGIN_LIMIT);
          return {
            events: events.map(({ id, at, event }) => ({ id, at, event })),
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

    /** CHỈ cho endpoint test-only: gắn passkey có sẵn khoá công khai (e2e cần xác minh lại). */
    async addPasskeyForTest(
      userId: string,
      passkey: { credentialId: string; publicKey: string },
    ): Promise<boolean> {
      const added = await store.forUser(userId).credentials.add({
        ...passkey,
        signCount: 0,
        transports: ['internal'],
        deviceLabel: 'Passkey e2e',
        backedUp: false,
      });
      return added.ok;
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
