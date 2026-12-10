import { sql } from 'drizzle-orm';
import {
  check,
  foreignKey,
  index,
  integer,
  sqliteTable,
  text,
  unique,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core';
import { bool, idColumn, isoTime, jsonText } from './columns';

/** Người dùng. Mọi bảng dữ liệu cá nhân trỏ về đây (app sẽ mở cho nhiều người). */
export const users = sqliteTable('users', {
  id: idColumn(),
  displayName: text('display_name').notNull(),
  createdAt: isoTime('created_at').notNull(),
});

export const userIdColumn = () =>
  text('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' });

/** Passkey (WebAuthn). `credential_id` base64url, duy nhất toàn hệ thống. */
export const credentials = sqliteTable(
  'credentials',
  {
    id: idColumn(),
    userId: userIdColumn(),
    credentialId: text('credential_id').notNull().unique(),
    /** Khoá công khai COSE, base64url. */
    publicKey: text('public_key').notNull(),
    signCount: integer('sign_count').notNull().default(0),
    /** JSON: string[] (AuthenticatorTransport). */
    transports: jsonText('transports').notNull(),
    deviceLabel: text('device_label'),
    backedUp: bool('backed_up').notNull().default(false),
    createdAt: isoTime('created_at').notNull(),
    lastUsedAt: isoTime('last_used_at'),
  },
  (t) => [index('credentials_user_idx').on(t.userId)],
);

/** Phiên. Chỉ lưu SHA-256 hex của ID phiên (SECURITY §1); ID thô không bao giờ vào D1. */
export const sessions = sqliteTable(
  'sessions',
  {
    idHash: text('id_hash').primaryKey(),
    userId: userIdColumn(),
    createdAt: isoTime('created_at').notNull(),
    expiresAt: isoTime('expires_at').notNull(),
    lastSeenAt: isoTime('last_seen_at').notNull(),
    revokedAt: isoTime('revoked_at'),
    deviceLabel: text('device_label'),
  },
  (t) => [
    index('sessions_user_idx').on(t.userId),
    // Đích của FK ghép (phiên, người dùng) từ challenge xác minh lại (T07).
    uniqueIndex('sessions_id_user_uq').on(t.idHash, t.userId),
  ],
);

/**
 * Nhật ký đăng nhập. Không lưu IP thô (Penn 2026-12-08): chỉ nhãn thiết bị và quốc gia.
 * `user_id` rỗng khi lần thử chưa xác định được người dùng.
 */
export const loginLog = sqliteTable(
  'login_log',
  {
    id: idColumn(),
    userId: text('user_id').references(() => users.id, { onDelete: 'cascade' }),
    at: isoTime('at').notNull(),
    method: text('method', { enum: ['passkey', 'recovery'] }).notNull(),
    result: text('result', { enum: ['ok', 'fail', 'locked'] }).notNull(),
    deviceLabel: text('device_label'),
    country: text('country'),
  },
  (t) => [
    index('login_log_user_at_idx').on(t.userId, t.at),
    check('login_log_method', sql`${t.method} IN ('passkey', 'recovery')`),
    check('login_log_result', sql`${t.result} IN ('ok', 'fail', 'locked')`),
  ],
);

/**
 * Bộ mã khôi phục hiện hành của một người dùng (T07, schema bản 2). `id` là ID công khai 80 bit nằm
 * trong mỗi mã, để tra đúng bộ mã trước khi băm. Thay bộ mới = xoá bộ cũ (mã cũ xoá dây chuyền).
 */
export const recoveryCodeSets = sqliteTable(
  'recovery_code_sets',
  {
    id: text('id').primaryKey(),
    userId: userIdColumn().unique(),
    createdAt: isoTime('created_at').notNull(),
  },
  (t) => [unique('recovery_code_sets_id_user_uq').on(t.id, t.userId)],
);

/** Mã khôi phục: chỉ lưu PBKDF2 của phần bí mật, salt riêng và số vòng (T07). */
export const recoveryCodes = sqliteTable(
  'recovery_codes',
  {
    id: idColumn(),
    setId: text('set_id').notNull(),
    userId: userIdColumn(),
    /** Vị trí 1–10 trong bộ; nằm trong mã (2 chữ số) để tra đúng một dòng. */
    slot: integer('slot').notNull(),
    codeHash: text('code_hash').notNull(),
    salt: text('salt').notNull(),
    iterations: integer('iterations').notNull(),
    usedAt: isoTime('used_at'),
    createdAt: isoTime('created_at').notNull(),
  },
  (t) => [
    index('recovery_codes_user_idx').on(t.userId),
    uniqueIndex('recovery_codes_set_slot_uq').on(t.setId, t.slot),
    foreignKey({
      columns: [t.setId, t.userId],
      foreignColumns: [recoveryCodeSets.id, recoveryCodeSets.userId],
    }).onDelete('cascade'),
    check('recovery_codes_iterations_positive', sql`${t.iterations} > 0`),
    check('recovery_codes_slot_range', sql`${t.slot} BETWEEN 1 AND 10`),
  ],
);

/**
 * Hạn mức thử mã khôi phục theo IP (T07). Có trước khi biết người dùng nên không có `user_id`
 * (ngoại lệ có chủ đích, Penn duyệt bản 2). `ip_key` = HMAC-SHA256 của IP đã chuẩn hoá: không lưu IP.
 * `attempt_*` là chỗ đang giữ của một lượt thử (một lượt mỗi IP); `expires_at` để dọn dòng cũ.
 */
export const authRecoveryLimits = sqliteTable(
  'auth_recovery_limits',
  {
    ipKey: text('ip_key').primaryKey(),
    failCount: integer('fail_count').notNull(),
    windowStartedAt: isoTime('window_started_at'),
    lockedUntil: isoTime('locked_until'),
    attemptId: text('attempt_id'),
    attemptExpiresAt: isoTime('attempt_expires_at'),
    expiresAt: isoTime('expires_at').notNull(),
  },
  (t) => [
    index('auth_recovery_limits_expires_idx').on(t.expiresAt),
    check('auth_recovery_limits_fail_count', sql`${t.failCount} BETWEEN 0 AND 5`),
    check(
      'auth_recovery_limits_attempt_pair',
      sql`(${t.attemptId} IS NULL) = (${t.attemptExpiresAt} IS NULL)`,
    ),
  ],
);

/**
 * Phiên khôi phục (cookie `__Host-recovery`, 5 phút): chỉ cho tạo passkey mới. Lưu SHA-256 của ID.
 */
export const authRecoveryGrants = sqliteTable(
  'auth_recovery_grants',
  {
    idHash: text('id_hash').primaryKey(),
    userId: userIdColumn(),
    createdAt: isoTime('created_at').notNull(),
    expiresAt: isoTime('expires_at').notNull(),
  },
  (t) => [
    index('auth_recovery_grants_user_idx').on(t.userId),
    index('auth_recovery_grants_expires_idx').on(t.expiresAt),
    uniqueIndex('auth_recovery_grants_id_user_uq').on(t.idHash, t.userId),
  ],
);

export const ACCOUNT_CHALLENGE_PURPOSES = [
  'replace_recovery',
  'add_passkey',
  'remove_passkey',
  'register_passkey',
  'recover_passkey',
] as const;

/**
 * Challenge gắn với một phiên (T07): xác minh lại trước thao tác nhạy cảm (`replace_recovery`,
 * `add_passkey`, `remove_passkey`), đăng ký passkey sau khi đã xác minh lại (`register_passkey`), hoặc
 * đăng ký passkey trong phiên khôi phục (`recover_passkey`). Đúng một trong hai FK có giá trị.
 */
export const authAccountChallenges = sqliteTable(
  'auth_account_challenges',
  {
    challenge: text('challenge').primaryKey(),
    purpose: text('purpose', { enum: ACCOUNT_CHALLENGE_PURPOSES }).notNull(),
    userId: userIdColumn(),
    sessionIdHash: text('session_id_hash'),
    recoveryIdHash: text('recovery_id_hash'),
    createdAt: isoTime('created_at').notNull(),
    expiresAt: isoTime('expires_at').notNull(),
  },
  (t) => [
    index('auth_account_challenges_session_idx').on(t.sessionIdHash),
    index('auth_account_challenges_recovery_idx').on(t.recoveryIdHash),
    index('auth_account_challenges_expires_idx').on(t.expiresAt),
    foreignKey({
      columns: [t.sessionIdHash, t.userId],
      foreignColumns: [sessions.idHash, sessions.userId],
    }).onDelete('cascade'),
    foreignKey({
      columns: [t.recoveryIdHash, t.userId],
      foreignColumns: [authRecoveryGrants.idHash, authRecoveryGrants.userId],
    }).onDelete('cascade'),
    check(
      'auth_account_challenges_owner',
      sql`(${t.purpose} = 'recover_passkey' AND ${t.recoveryIdHash} IS NOT NULL AND ${t.sessionIdHash} IS NULL) OR (${t.purpose} IN ('replace_recovery', 'add_passkey', 'remove_passkey', 'register_passkey') AND ${t.sessionIdHash} IS NOT NULL AND ${t.recoveryIdHash} IS NULL)`,
    ),
  ],
);

/** Sự kiện bảo mật hiện ở MSecurity cạnh nhật ký đăng nhập (T07). */
export const authSecurityEvents = sqliteTable(
  'auth_security_events',
  {
    id: idColumn(),
    userId: userIdColumn(),
    at: isoTime('at').notNull(),
    event: text('event', { enum: ['email_failed', 'passkey_added'] }).notNull(),
  },
  (t) => [
    index('auth_security_events_user_at_idx').on(t.userId, t.at),
    check('auth_security_events_event', sql`${t.event} IN ('email_failed', 'passkey_added')`),
  ],
);

/**
 * Challenge WebAuthn đang chờ (T06): dùng đúng một lần, hạn 5 phút. Xoá khi dùng (`DELETE …
 * RETURNING` nên hai request cùng challenge chỉ một cái qua) và dọn bản hết hạn khi tạo mới.
 *
 * `user_id` KHÔNG có FK: với `setup` đó là id của người dùng sắp được tạo (cũng là WebAuthn
 * user handle), chưa có trong `users`. Với `add` là người đang đăng nhập; `login` thì rỗng.
 */
export const authChallenges = sqliteTable(
  'auth_challenges',
  {
    challenge: text('challenge').primaryKey(),
    purpose: text('purpose', { enum: ['setup', 'login', 'add'] }).notNull(),
    userId: text('user_id'),
    createdAt: isoTime('created_at').notNull(),
    expiresAt: isoTime('expires_at').notNull(),
  },
  (t) => [
    index('auth_challenges_expires_idx').on(t.expiresAt),
    check('auth_challenges_purpose', sql`${t.purpose} IN ('setup', 'login', 'add')`),
  ],
);
