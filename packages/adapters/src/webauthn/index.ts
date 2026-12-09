import {
  err,
  ok,
  type AuthenticationResponse,
  type NewCredential,
  type RegistrationResponse,
  type Result,
} from '@run-planner/contracts';
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON,
} from '@simplewebauthn/server';
import { isoBase64URL, isoUint8Array } from '@simplewebauthn/server/helpers';

/*
 * Adapter WebAuthn (T06): bọc `@simplewebauthn/server` thành các hàm thuần dữ liệu cho service
 * auth. Service không import thư viện; adapter không chứa nghiệp vụ (ARCHITECTURE §3).
 */

/** Relying Party: host hiện tại của Worker (RP ID) và origin đầy đủ của nó. */
export interface RelyingParty {
  readonly id: string;
  readonly name: string;
  readonly origin: string;
}

/** Kiểm và tiêu thụ challenge (một lần). Trả `false` thì lần xác minh thất bại. */
export type ChallengeCheck = (challenge: string) => Promise<boolean>;

export interface StoredPasskey {
  readonly credentialId: string;
  /** Khoá công khai COSE, base64url. */
  readonly publicKey: string;
  readonly signCount: number;
  readonly transports: readonly string[];
}

/** Lỗi xác minh: chữ ký sai, challenge sai/đã dùng, origin hay RP ID sai, thiếu xác minh người dùng. */
export type CeremonyError = 'invalid';

/** WebAuthn L3 khuyến nghị 300 000 ms khi buộc xác minh người dùng; khớp hạn challenge 5 phút. */
const CEREMONY_TIMEOUT_MS = 300_000;

// Thư viện kiểm cấu trúc lại lần nữa; body đã qua Zod ở route nên ép kiểu ở đây là an toàn.
const asRegistrationJson = (r: RegistrationResponse) => r as unknown as RegistrationResponseJSON;
const asAuthenticationJson = (r: AuthenticationResponse) =>
  r as unknown as AuthenticationResponseJSON;

export function simpleWebAuthn() {
  return {
    /** Options cho `navigator.credentials.create`: passkey discoverable, buộc Face ID/Touch ID. */
    async registrationOptions(input: {
      rp: RelyingParty;
      userHandle: string;
      userName: string;
      challenge: Uint8Array<ArrayBuffer>;
      exclude: readonly StoredPasskey[];
    }): Promise<{ options: Record<string, unknown>; challenge: string }> {
      const options = await generateRegistrationOptions({
        rpName: input.rp.name,
        rpID: input.rp.id,
        userName: input.userName,
        userDisplayName: input.userName,
        userID: isoUint8Array.fromUTF8String(input.userHandle),
        challenge: input.challenge,
        timeout: CEREMONY_TIMEOUT_MS,
        attestationType: 'none',
        excludeCredentials: input.exclude.map((p) => ({
          id: p.credentialId,
          transports: [...p.transports],
        })),
        authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
      });
      return { options: { ...options }, challenge: options.challenge };
    },

    async verifyRegistration(input: {
      rp: RelyingParty;
      response: RegistrationResponse;
      checkChallenge: ChallengeCheck;
    }): Promise<Result<Omit<NewCredential, 'deviceLabel'>, CeremonyError>> {
      try {
        const result = await verifyRegistrationResponse({
          response: asRegistrationJson(input.response),
          expectedChallenge: input.checkChallenge,
          expectedOrigin: input.rp.origin,
          expectedRPID: input.rp.id,
          requireUserVerification: true,
        });
        if (!result.verified) return err('invalid');
        const { credential, credentialBackedUp } = result.registrationInfo;
        return ok({
          credentialId: credential.id,
          publicKey: isoBase64URL.fromBuffer(credential.publicKey),
          signCount: credential.counter,
          transports: input.response.response.transports ?? [],
          backedUp: credentialBackedUp,
        });
      } catch {
        // Thư viện ném lỗi cho mọi trường hợp không hợp lệ; không lộ chi tiết ra ngoài.
        return err('invalid');
      }
    },

    /** Options cho `navigator.credentials.get`: không `allowCredentials` (passkey tự chọn). */
    async authenticationOptions(input: {
      rp: RelyingParty;
      challenge: Uint8Array<ArrayBuffer>;
    }): Promise<{ options: Record<string, unknown>; challenge: string }> {
      const options = await generateAuthenticationOptions({
        rpID: input.rp.id,
        challenge: input.challenge,
        timeout: CEREMONY_TIMEOUT_MS,
        userVerification: 'required',
      });
      return { options: { ...options }, challenge: options.challenge };
    },

    /** Xác minh chữ ký; bộ đếm không tăng (khi có dùng) thì thư viện từ chối (nghi bị sao chép khoá). */
    async verifyAuthentication(input: {
      rp: RelyingParty;
      response: AuthenticationResponse;
      checkChallenge: ChallengeCheck;
      passkey: StoredPasskey;
      userHandle: string;
    }): Promise<Result<{ signCount: number }, CeremonyError>> {
      // userHandle (nếu authenticator gửi) phải là chủ của passkey (WebAuthn L3 §7.2 bước 6).
      const handle = input.response.response.userHandle;
      if (handle !== undefined && handle !== isoBase64URL.fromUTF8String(input.userHandle))
        return err('invalid');
      try {
        const result = await verifyAuthenticationResponse({
          response: asAuthenticationJson(input.response),
          expectedChallenge: input.checkChallenge,
          expectedOrigin: input.rp.origin,
          expectedRPID: input.rp.id,
          credential: {
            id: input.passkey.credentialId,
            publicKey: isoBase64URL.toBuffer(input.passkey.publicKey),
            counter: input.passkey.signCount,
            transports: [...input.passkey.transports],
          },
          requireUserVerification: true,
        });
        if (!result.verified) return err('invalid');
        return ok({ signCount: result.authenticationInfo.newCounter });
      } catch {
        return err('invalid');
      }
    },
  };
}
