import { and, desc, eq, gt, isNull } from 'drizzle-orm';
import type { SQLiteColumn } from 'drizzle-orm/sqlite-core';
import {
  CredentialTransportsSchema,
  err,
  ok,
  type CredentialRecord,
  type LoginLogRecord,
  type LoginMethod,
  type LoginResult,
  type NewCredential,
  type NewRecoveryCode,
  type RecoveryCodeRecord,
  type RepoError,
  type Result,
  type SessionRecord,
  type UserRecord,
} from '@run-planner/contracts';
import {
  chunkRows,
  isUniqueViolation,
  parseJson,
  runBatch,
  type Db,
  type RepoDeps,
} from '../client';
import { credentials, loginLog, recoveryCodes, sessions, users } from '../schema';

type CredentialRow = typeof credentials.$inferSelect;

function toCredential(row: CredentialRow): Result<CredentialRecord, RepoError> {
  const transports = parseJson(CredentialTransportsSchema, row.transports);
  if (!transports.ok) return transports;
  return ok({ ...row, transports: transports.value });
}

export interface LoginAttempt {
  readonly userId: string | null;
  readonly method: LoginMethod;
  readonly result: LoginResult;
  readonly deviceLabel: string | null;
  readonly country: string | null;
}

/**
 * Tra cứu lúc đăng nhập, khi CHƯA biết người dùng. Ngoại lệ có chủ đích của quy tắc "mọi truy vấn
 * lọc theo user": chỉ dùng trong luồng xác thực (T06, T07).
 */
export function authLookupRepo(db: Db, deps: RepoDeps) {
  return {
    async createUser(displayName: string): Promise<UserRecord> {
      const row = { id: deps.newId(), displayName, createdAt: deps.now() };
      await db.insert(users).values(row);
      return row;
    },

    async findCredential(
      credentialId: string,
    ): Promise<Result<CredentialRecord | null, RepoError>> {
      const row = await db.query.credentials.findFirst({
        where: eq(credentials.credentialId, credentialId),
      });
      return row ? toCredential(row) : ok(null);
    },

    /** Phiên còn hiệu lực: chưa thu hồi và chưa hết hạn (so với `deps.now()`). Khác thì `null`. */
    async findActiveSession(idHash: string): Promise<SessionRecord | null> {
      const row = await db.query.sessions.findFirst({
        where: and(
          eq(sessions.idHash, idHash),
          isNull(sessions.revokedAt),
          gt(sessions.expiresAt, deps.now()),
        ),
      });
      return row ?? null;
    },

    async logLoginAttempt(attempt: LoginAttempt): Promise<void> {
      // Liệt kê từng trường: object thừa khoá lúc chạy không ghi đè được id hay thời điểm.
      await db.insert(loginLog).values({
        id: deps.newId(),
        at: deps.now(),
        userId: attempt.userId,
        method: attempt.method,
        result: attempt.result,
        deviceLabel: attempt.deviceLabel,
        country: attempt.country,
      });
    },
  };
}

/** Dữ liệu đăng nhập của MỘT người dùng: mọi truy vấn lọc theo `userId`. */
export function userAuthRepo(db: Db, deps: RepoDeps, userId: string) {
  const mine = (t: { userId: SQLiteColumn }) => eq(t.userId, userId);

  return {
    async getUser(): Promise<UserRecord | null> {
      return (await db.query.users.findFirst({ where: eq(users.id, userId) })) ?? null;
    },

    credentials: {
      async add(c: NewCredential): Promise<Result<CredentialRecord, RepoError>> {
        // Liệt kê từng trường: object thừa `userId`/`id` lúc chạy không gắn được passkey sang người khác.
        const row = {
          id: deps.newId(),
          userId,
          credentialId: c.credentialId,
          publicKey: c.publicKey,
          signCount: c.signCount,
          transports: JSON.stringify(c.transports),
          deviceLabel: c.deviceLabel,
          backedUp: c.backedUp,
          createdAt: deps.now(),
          lastUsedAt: null,
        };
        try {
          await db.insert(credentials).values(row);
        } catch (e) {
          if (isUniqueViolation(e)) return err('conflict');
          throw e;
        }
        return toCredential(row);
      },

      async list(): Promise<Result<CredentialRecord[], RepoError>> {
        const rows = await db.query.credentials.findMany({
          where: mine(credentials),
          orderBy: credentials.createdAt,
        });
        const out: CredentialRecord[] = [];
        for (const row of rows) {
          const c = toCredential(row);
          if (!c.ok) return c;
          out.push(c.value);
        }
        return ok(out);
      },

      async recordUse(id: string, signCount: number): Promise<Result<void, RepoError>> {
        const res = await db
          .update(credentials)
          .set({ signCount, lastUsedAt: deps.now() })
          .where(and(eq(credentials.id, id), mine(credentials)))
          .returning({ id: credentials.id });
        return res.length === 1 ? ok(undefined) : err('not_found');
      },

      async remove(id: string): Promise<Result<void, RepoError>> {
        const res = await db
          .delete(credentials)
          .where(and(eq(credentials.id, id), mine(credentials)))
          .returning({ id: credentials.id });
        return res.length === 1 ? ok(undefined) : err('not_found');
      },
    },

    sessions: {
      async create(s: {
        idHash: string;
        expiresAt: string;
        deviceLabel: string | null;
      }): Promise<SessionRecord> {
        const now = deps.now();
        const row = { ...s, userId, createdAt: now, lastSeenAt: now, revokedAt: null };
        await db.insert(sessions).values(row);
        return row;
      },

      /** Cập nhật lần thấy cuối; phiên đã thu hồi thì `not_found`. */
      async touch(idHash: string): Promise<Result<void, RepoError>> {
        const res = await db
          .update(sessions)
          .set({ lastSeenAt: deps.now() })
          .where(and(eq(sessions.idHash, idHash), mine(sessions), isNull(sessions.revokedAt)))
          .returning({ id: sessions.idHash });
        return res.length === 1 ? ok(undefined) : err('not_found');
      },

      async revoke(idHash: string): Promise<Result<void, RepoError>> {
        const res = await db
          .update(sessions)
          .set({ revokedAt: deps.now() })
          .where(and(eq(sessions.idHash, idHash), mine(sessions), isNull(sessions.revokedAt)))
          .returning({ id: sessions.idHash });
        return res.length === 1 ? ok(undefined) : err('not_found');
      },

      async revokeAll(): Promise<number> {
        const res = await db
          .update(sessions)
          .set({ revokedAt: deps.now() })
          .where(and(mine(sessions), isNull(sessions.revokedAt)))
          .returning({ id: sessions.idHash });
        return res.length;
      },

      async list(): Promise<SessionRecord[]> {
        return db.query.sessions.findMany({
          where: mine(sessions),
          orderBy: desc(sessions.lastSeenAt),
        });
      },
    },

    loginLog: {
      async recent(limit: number): Promise<LoginLogRecord[]> {
        return db.query.loginLog.findMany({
          where: eq(loginLog.userId, userId),
          orderBy: desc(loginLog.at),
          limit: Number.isInteger(limit) ? Math.min(Math.max(limit, 1), 100) : 20,
        });
      },
    },

    recoveryCodes: {
      /** Thay toàn bộ mã (sinh lại): xoá mã cũ và thêm mã mới trong một batch. */
      async replaceAll(codes: readonly NewRecoveryCode[]): Promise<void> {
        const now = deps.now();
        const rows = codes.map((c) => ({
          codeHash: c.codeHash,
          salt: c.salt,
          iterations: c.iterations,
          id: deps.newId(),
          userId,
          createdAt: now,
        }));
        await runBatch(db, [
          db.delete(recoveryCodes).where(mine(recoveryCodes)),
          ...chunkRows(recoveryCodes, rows).map((part) => db.insert(recoveryCodes).values(part)),
        ]);
      },

      async listUnused(): Promise<RecoveryCodeRecord[]> {
        return db
          .select({
            id: recoveryCodes.id,
            codeHash: recoveryCodes.codeHash,
            salt: recoveryCodes.salt,
            iterations: recoveryCodes.iterations,
            usedAt: recoveryCodes.usedAt,
            createdAt: recoveryCodes.createdAt,
          })
          .from(recoveryCodes)
          .where(and(mine(recoveryCodes), isNull(recoveryCodes.usedAt)));
      },

      /** Đánh dấu đã dùng; chỉ thành công một lần (mã dùng một lần). */
      async markUsed(id: string): Promise<Result<void, RepoError>> {
        const res = await db
          .update(recoveryCodes)
          .set({ usedAt: deps.now() })
          .where(and(eq(recoveryCodes.id, id), mine(recoveryCodes), isNull(recoveryCodes.usedAt)))
          .returning({ id: recoveryCodes.id });
        return res.length === 1 ? ok(undefined) : err('not_found');
      },
    },
  };
}
