import { z } from 'zod';

/*
 * Hợp đồng API đăng nhập (T06). Mọi body đi vào được kiểm bằng các schema này trước khi tới service;
 * mọi chuỗi đều có giới hạn độ dài (body tổng còn bị chặn 16 KB ở route).
 */

const base64url = (max: number) =>
  z
    .string()
    .min(1)
    .max(max)
    .regex(/^[A-Za-z0-9_-]+$/);

/** ID phiên trong cookie `__Host-session`: 32 byte ngẫu nhiên, base64url không đệm = 43 ký tự. */
export const SessionCookieValueSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);

/** `SETUP_TOKEN` người dùng gõ vào màn thiết lập (cùng giới hạn với biến môi trường). */
export const SetupTokenSchema = z.string().min(32).max(256);

const TransportsSchema = z.array(z.string().max(32)).max(16);

/** `PublicKeyCredential` của lần đăng ký, dạng JSON (WebAuthn L3 `toJSON()`). */
export const RegistrationResponseSchema = z.object({
  id: base64url(1400),
  rawId: base64url(1400),
  type: z.literal('public-key'),
  response: z.object({
    clientDataJSON: base64url(4096),
    attestationObject: base64url(8192),
    authenticatorData: base64url(8192).optional(),
    transports: TransportsSchema.optional(),
    publicKeyAlgorithm: z.number().int().optional(),
    publicKey: base64url(2048).optional(),
  }),
  authenticatorAttachment: z.enum(['platform', 'cross-platform']).optional(),
  clientExtensionResults: z.record(z.string(), z.unknown()),
});
export type RegistrationResponse = z.infer<typeof RegistrationResponseSchema>;

/** `PublicKeyCredential` của lần đăng nhập, dạng JSON. */
export const AuthenticationResponseSchema = z.object({
  id: base64url(1400),
  rawId: base64url(1400),
  type: z.literal('public-key'),
  response: z.object({
    clientDataJSON: base64url(4096),
    authenticatorData: base64url(8192),
    signature: base64url(1024),
    userHandle: base64url(128).optional(),
  }),
  authenticatorAttachment: z.enum(['platform', 'cross-platform']).optional(),
  clientExtensionResults: z.record(z.string(), z.unknown()),
});
export type AuthenticationResponse = z.infer<typeof AuthenticationResponseSchema>;

/** Tên hiển thị của người dùng (hiện trong hộp thoại passkey của hệ điều hành). */
export const DisplayNameSchema = z.string().trim().min(1).max(60);

export const SetupOptionsRequestSchema = z.object({
  setupToken: SetupTokenSchema,
  displayName: DisplayNameSchema,
});
export type SetupOptionsRequest = z.infer<typeof SetupOptionsRequestSchema>;

export const SetupVerifyRequestSchema = z.object({
  setupToken: SetupTokenSchema,
  displayName: DisplayNameSchema,
  response: RegistrationResponseSchema,
});
export type SetupVerifyRequest = z.infer<typeof SetupVerifyRequestSchema>;

export const LoginVerifyRequestSchema = z.object({ response: AuthenticationResponseSchema });
export type LoginVerifyRequest = z.infer<typeof LoginVerifyRequestSchema>;

export const AddPasskeyVerifyRequestSchema = z.object({ response: RegistrationResponseSchema });
export type AddPasskeyVerifyRequest = z.infer<typeof AddPasskeyVerifyRequestSchema>;

/**
 * Options cho `navigator.credentials.create/get` (dạng JSON của WebAuthn). Thư viện phía trình
 * duyệt tự kiểm cấu trúc; ở đây chỉ chắc là object.
 */
export const PasskeyOptionsResponseSchema = z.object({
  options: z.record(z.string(), z.unknown()),
});
export type PasskeyOptionsResponse = z.infer<typeof PasskeyOptionsResponseSchema>;

export const MeResponseSchema = z.object({
  user: z.object({ id: z.string(), displayName: z.string() }),
});
export type MeResponse = z.infer<typeof MeResponseSchema>;

export const PasskeyDtoSchema = z.object({
  id: z.string(),
  deviceLabel: z.string().nullable(),
  backedUp: z.boolean(),
  createdAt: z.string(),
  lastUsedAt: z.string().nullable(),
});
export type PasskeyDto = z.infer<typeof PasskeyDtoSchema>;

export const PasskeyListResponseSchema = z.object({ passkeys: z.array(PasskeyDtoSchema) });
export type PasskeyListResponse = z.infer<typeof PasskeyListResponseSchema>;

/** Phiên đang hiệu lực. `id` là hash của ID phiên (không suy ngược ra cookie được). */
export const SessionDtoSchema = z.object({
  id: z.string(),
  deviceLabel: z.string().nullable(),
  createdAt: z.string(),
  lastSeenAt: z.string(),
  expiresAt: z.string(),
  current: z.boolean(),
});
export type SessionDto = z.infer<typeof SessionDtoSchema>;

export const SessionListResponseSchema = z.object({ sessions: z.array(SessionDtoSchema) });
export type SessionListResponse = z.infer<typeof SessionListResponseSchema>;

export const LoginLogEntrySchema = z.object({
  id: z.string(),
  at: z.iso.datetime(),
  method: z.enum(['passkey', 'recovery']),
  result: z.enum(['ok', 'fail', 'locked']),
  deviceLabel: z.string().nullable(),
  country: z
    .string()
    .regex(/^[A-Z]{2}$/)
    .nullable(),
});
export type LoginLogEntry = z.infer<typeof LoginLogEntrySchema>;

/** Sự kiện bảo mật (T07): email báo dùng mã không gửi được, passkey mới được thêm. */
export const SecurityEventDtoSchema = z.object({
  id: z.string(),
  at: z.iso.datetime(),
  event: z.enum(['email_failed', 'passkey_added']),
});
export type SecurityEventDto = z.infer<typeof SecurityEventDtoSchema>;

export const LoginLogResponseSchema = z.object({
  entries: z.array(LoginLogEntrySchema),
  events: z.array(SecurityEventDtoSchema),
});
export type LoginLogResponse = z.infer<typeof LoginLogResponseSchema>;

/*
 * Mã khôi phục (T07, schema bản 2). Một mã = ID bộ mã 16 ký tự Base32 + vị trí `01`–`10` + 26 ký tự
 * Base32 bí mật (130 bit), hiển thị thành nhóm 4 ký tự. Người dùng có thể gõ thường, có dấu cách
 * hay gạch nối: server chuẩn hoá rồi mới kiểm định dạng.
 */
export const RecoveryCodeInputSchema = z.string().min(1).max(128);

export const RecoveryRequestSchema = z.object({
  code: RecoveryCodeInputSchema,
  turnstileToken: z.string().min(1).max(2048),
});
export type RecoveryRequest = z.infer<typeof RecoveryRequestSchema>;

/** Site key Turnstile công khai cho màn MRecovery. */
export const RecoveryConfigResponseSchema = z.object({ siteKey: z.string().min(1).max(128) });
export type RecoveryConfigResponse = z.infer<typeof RecoveryConfigResponseSchema>;

/** Thao tác cần xác minh passkey lại ngay trước đó. */
export const ReauthPurposeSchema = z.enum(['replace_recovery', 'add_passkey', 'remove_passkey']);
export type ReauthPurpose = z.infer<typeof ReauthPurposeSchema>;

export const ReauthOptionsRequestSchema = z.object({ purpose: ReauthPurposeSchema });

/** Body của thao tác nhạy cảm: kết quả `navigator.credentials.get` vừa ký challenge xác minh lại. */
export const ReauthRequestSchema = z.object({ reauth: AuthenticationResponseSchema });
export type ReauthRequest = z.infer<typeof ReauthRequestSchema>;

/** Mã thô, chỉ trả MỘT lần lúc tạo bộ mới (`no-store`). */
export const RecoveryCodesResponseSchema = z.object({
  codes: z.array(z.string().regex(/^[A-Z2-7]{4}(-[A-Z0-9]{4}){10}$/)).length(10),
});
export type RecoveryCodesResponse = z.infer<typeof RecoveryCodesResponseSchema>;

export const RecoveryStatusResponseSchema = z.object({
  summary: z
    .object({
      total: z.number().int().nonnegative(),
      remaining: z.number().int().nonnegative(),
      createdAt: z.iso.datetime(),
    })
    .nullable(),
});
export type RecoveryStatusResponse = z.infer<typeof RecoveryStatusResponseSchema>;

/** CHỈ cho `POST /api/__test__/session` (ENV=test): người dùng mới, hoặc thêm phiên cho `userId`. */
export const TestSessionRequestSchema = z.object({
  displayName: DisplayNameSchema.optional(),
  userId: z.uuid().optional(),
});

/** CHỈ cho `POST /api/__test__/passkey` (ENV=test): passkey có sẵn khoá công khai COSE. */
export const TestPasskeyRequestSchema = z.object({
  userId: z.uuid(),
  credentialId: base64url(1400),
  publicKey: base64url(2048),
});

/** Mục đích của một challenge WebAuthn: thiết lập lần đầu, đăng nhập, thêm passkey. */
export type ChallengePurpose = 'setup' | 'login' | 'add';
