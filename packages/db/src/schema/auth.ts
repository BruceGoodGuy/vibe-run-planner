import { sql } from 'drizzle-orm';
import { check, index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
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
  (t) => [index('sessions_user_idx').on(t.userId)],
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
  (t) => [index('login_log_user_at_idx').on(t.userId, t.at)],
);

/** Mã khôi phục: chỉ lưu hash + salt (cách băm chốt ở T07). */
export const recoveryCodes = sqliteTable(
  'recovery_codes',
  {
    id: idColumn(),
    userId: userIdColumn(),
    codeHash: text('code_hash').notNull(),
    salt: text('salt').notNull(),
    iterations: integer('iterations').notNull(),
    usedAt: isoTime('used_at'),
    createdAt: isoTime('created_at').notNull(),
  },
  (t) => [
    index('recovery_codes_user_idx').on(t.userId),
    check('recovery_codes_iterations_positive', sql`${t.iterations} > 0`),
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
