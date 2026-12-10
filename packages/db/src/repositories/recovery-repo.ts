import { and, desc, eq, gt, inArray, isNull, lte, or, sql } from 'drizzle-orm';
import {
  err,
  ok,
  type AccountChallengePurpose,
  type NewCredential,
  type RecoveryCodeSummary,
  type RepoError,
  type Result,
  type SecurityEventKind,
  type SecurityEventRecord,
} from '@run-planner/contracts';
import { chunkRows, isUniqueViolation, runBatch, type Db, type RepoDeps } from '../client';
import {
  authAccountChallenges,
  authRecoveryGrants,
  authRecoveryLimits,
  authSecurityEvents,
  credentials,
  loginLog,
  recoveryCodeSets,
  recoveryCodes,
  sessions,
} from '../schema';
import type { NewSession } from './auth-repo';

/*
 * Mã khôi phục, hạn mức theo IP, phiên khôi phục và challenge gắn phiên (T07, schema bản 2 Penn
 * duyệt 2026-12-10). Mọi thay đổi trạng thái là một câu lệnh có điều kiện hoặc một batch D1 (một
 * transaction), để các request song song không lọt qua bộ đếm hay dùng một mã hai lần.
 */

const iso = (ms: number) => new Date(ms).toISOString();

/** Hạn mức của luồng mã khôi phục. Service truyền vào từ policy (có nguồn). */
export interface RecoveryLimitPolicy {
  /** Số lần sai trong một cửa sổ thì khoá. */
  readonly maxFails: number;
  /** Độ dài cửa sổ đếm lần sai, tính từ lần sai đầu. */
  readonly windowMs: number;
  /** Thời gian khoá, tính từ lần sai làm khoá. */
  readonly lockMs: number;
  /** Hạn của một chỗ đang giữ (một lượt thử). */
  readonly attemptMs: number;
}

export type ReserveError =
  { readonly kind: 'locked'; readonly lockedUntil: string } | { readonly kind: 'busy' };

export interface StoredRecoveryCode {
  readonly id: string;
  readonly userId: string;
  readonly codeHash: string;
  readonly salt: string;
  readonly iterations: number;
  readonly usedAt: string | null;
}

export interface NewRecoveryCodeRow {
  readonly slot: number;
  readonly codeHash: string;
  readonly salt: string;
  readonly iterations: number;
}

export interface ClientMeta {
  readonly deviceLabel: string | null;
  readonly country: string | null;
}

/** Tra cứu và ghi trước khi biết người dùng: chỉ dùng trong luồng khôi phục và challenge gắn phiên. */
export function recoveryLookupRepo(db: Db, deps: RepoDeps) {
  const nowMs = () => Date.parse(deps.now());

  /** Lượt `attemptId` còn giữ chỗ của `ipKey` (chưa hết hạn, chưa bị khoá). */
  const ownsAttempt = (ipKey: string, attemptId: string, now: string) => sql`EXISTS (
    SELECT 1 FROM ${authRecoveryLimits}
    WHERE ${authRecoveryLimits.ipKey} = ${ipKey}
      AND ${authRecoveryLimits.attemptId} = ${attemptId}
      AND ${authRecoveryLimits.attemptExpiresAt} > ${now}
      AND (${authRecoveryLimits.lockedUntil} IS NULL OR ${authRecoveryLimits.lockedUntil} <= ${now}))`;

  const grantExists = (idHash: string, userId: string) => sql`EXISTS (
    SELECT 1 FROM ${authRecoveryGrants}
    WHERE ${authRecoveryGrants.idHash} = ${idHash} AND ${authRecoveryGrants.userId} = ${userId})`;

  return {
    /**
     * Giữ chỗ cho một lượt thử của IP: một câu upsert có điều kiện. Bị khoá hoặc đang có lượt khác
     * còn hạn thì không giữ được. Khoá hết hạn hoặc cửa sổ hết hạn thì đặt lại bộ đếm. Dọn một lô
     * nhỏ dòng hết hạn trong cùng batch.
     */
    async reserveAttempt(
      ipKey: string,
      attemptId: string,
      policy: RecoveryLimitPolicy,
    ): Promise<Result<void, ReserveError>> {
      const ms = nowMs();
      const now = iso(ms);
      const windowCutoff = iso(ms - policy.windowMs);
      const attemptExpiresAt = iso(ms + policy.attemptMs);
      const rowExpiresAt = iso(ms + Math.max(policy.windowMs, policy.lockMs, policy.attemptMs));
      const t = authRecoveryLimits;
      const lockOver = sql`(${t.lockedUntil} IS NOT NULL AND ${t.lockedUntil} <= ${now})`;
      const windowOver = sql`(${t.windowStartedAt} IS NOT NULL AND ${t.windowStartedAt} <= ${windowCutoff})`;
      const reset = sql`(${lockOver} OR ${windowOver})`;
      const [, reserved] = await db.batch([
        db
          .delete(t)
          .where(
            inArray(
              t.ipKey,
              db.select({ ipKey: t.ipKey }).from(t).where(lte(t.expiresAt, now)).limit(50),
            ),
          ),
        db
          .insert(t)
          .values({
            ipKey,
            failCount: 0,
            windowStartedAt: null,
            lockedUntil: null,
            attemptId,
            attemptExpiresAt,
            expiresAt: rowExpiresAt,
          })
          .onConflictDoUpdate({
            target: t.ipKey,
            set: {
              failCount: sql`CASE WHEN ${reset} THEN 0 ELSE ${t.failCount} END`,
              windowStartedAt: sql`CASE WHEN ${reset} THEN NULL ELSE ${t.windowStartedAt} END`,
              lockedUntil: sql`CASE WHEN ${lockOver} THEN NULL ELSE ${t.lockedUntil} END`,
              attemptId,
              attemptExpiresAt,
              expiresAt: rowExpiresAt,
            },
            setWhere: and(
              or(isNull(t.lockedUntil), lte(t.lockedUntil, now)),
              or(isNull(t.attemptId), lte(t.attemptExpiresAt, now)),
            ),
          })
          .returning({ ipKey: t.ipKey }),
      ]);
      if (reserved.length === 1) return ok(undefined);
      const row = await db.query.authRecoveryLimits.findFirst({
        columns: { lockedUntil: true },
        where: eq(t.ipKey, ipKey),
      });
      return row?.lockedUntil && row.lockedUntil > now
        ? err({ kind: 'locked', lockedUntil: row.lockedUntil })
        : err({ kind: 'busy' });
    },

    /**
     * Chốt lượt sai của chỗ đang giữ. Lần sai đầu (hoặc khi cửa sổ cũ đã hết) mở cửa sổ mới; lần sai
     * thứ `maxFails` trong cửa sổ khoá IP `lockMs` kể từ lúc này. Lượt đã mất chỗ (hết hạn, bị thay)
     * thì `not_found` và không đổi gì.
     */
    async failAttempt(
      ipKey: string,
      attemptId: string,
      policy: RecoveryLimitPolicy,
    ): Promise<Result<{ lockedUntil: string | null }, RepoError>> {
      const ms = nowMs();
      const now = iso(ms);
      const windowCutoff = iso(ms - policy.windowMs);
      const lockUntil = iso(ms + policy.lockMs);
      const rowExpiresAt = iso(ms + Math.max(policy.windowMs, policy.lockMs, policy.attemptMs));
      const t = authRecoveryLimits;
      const fresh = sql`(${t.windowStartedAt} IS NULL OR ${t.windowStartedAt} <= ${windowCutoff})`;
      const count = sql`(CASE WHEN ${fresh} THEN 1 ELSE ${t.failCount} + 1 END)`;
      const rows = await db
        .update(t)
        .set({
          failCount: count,
          windowStartedAt: sql`CASE WHEN ${fresh} THEN ${now} ELSE ${t.windowStartedAt} END`,
          lockedUntil: sql`CASE WHEN ${count} >= ${policy.maxFails} THEN ${lockUntil} ELSE NULL END`,
          attemptId: null,
          attemptExpiresAt: null,
          expiresAt: rowExpiresAt,
        })
        .where(and(eq(t.ipKey, ipKey), eq(t.attemptId, attemptId), gt(t.attemptExpiresAt, now)))
        .returning({ lockedUntil: t.lockedUntil });
      const [row] = rows;
      return row ? ok({ lockedUntil: row.lockedUntil }) : err('not_found');
    },

    /** Trả chỗ khi lỗi hạ tầng; giữ nguyên bộ đếm và cửa sổ. Chỉ chủ chỗ trả được. */
    async releaseAttempt(ipKey: string, attemptId: string): Promise<void> {
      await db
        .update(authRecoveryLimits)
        .set({ attemptId: null, attemptExpiresAt: null })
        .where(
          and(eq(authRecoveryLimits.ipKey, ipKey), eq(authRecoveryLimits.attemptId, attemptId)),
        );
    },

    /** Mã theo (bộ, vị trí), kèm chủ tài khoản. Không có thì `null`. */
    async findCode(setId: string, slot: number): Promise<StoredRecoveryCode | null> {
      const row = await db.query.recoveryCodes.findFirst({
        columns: {
          id: true,
          userId: true,
          codeHash: true,
          salt: true,
          iterations: true,
          usedAt: true,
        },
        where: and(eq(recoveryCodes.setId, setId), eq(recoveryCodes.slot, slot)),
      });
      return row ?? null;
    },

    /**
     * Mã đúng: cấp phiên khôi phục, đánh dấu mã đã dùng, trả chỗ (giữ bộ đếm của IP) và ghi nhật ký
     * `ok`, trong MỘT batch. Phiên chỉ được chèn khi mã vẫn thuộc bộ hiện hành, chưa dùng, và lượt
     * vẫn giữ chỗ; các lệnh sau phụ thuộc vào phiên vừa chèn. Chèn 0 dòng thì `conflict`.
     */
    async redeemCode(input: {
      ipKey: string;
      attemptId: string;
      codeId: string;
      userId: string;
      grantIdHash: string;
      grantExpiresAt: string;
      client: ClientMeta;
    }): Promise<Result<void, RepoError>> {
      const now = deps.now();
      const { ipKey, attemptId, codeId, userId, grantIdHash } = input;
      const granted = grantExists(grantIdHash, userId);
      // INSERT … SELECT liệt kê đủ cột theo thứ tự của bảng (Drizzle chèn vào mọi cột).
      const [inserted] = await db.batch([
        db
          .insert(authRecoveryGrants)
          .select(
            sql`SELECT ${grantIdHash}, ${userId}, ${now}, ${input.grantExpiresAt}
              WHERE EXISTS (
                SELECT 1 FROM ${recoveryCodes}
                JOIN ${recoveryCodeSets} ON ${recoveryCodeSets.id} = ${recoveryCodes.setId}
                  AND ${recoveryCodeSets.userId} = ${recoveryCodes.userId}
                WHERE ${recoveryCodes.id} = ${codeId} AND ${recoveryCodes.userId} = ${userId}
                  AND ${recoveryCodes.usedAt} IS NULL)
              AND ${ownsAttempt(ipKey, attemptId, now)}`,
          )
          .returning({ idHash: authRecoveryGrants.idHash }),
        db
          .update(recoveryCodes)
          .set({ usedAt: now })
          .where(
            and(
              eq(recoveryCodes.id, codeId),
              eq(recoveryCodes.userId, userId),
              isNull(recoveryCodes.usedAt),
              granted,
            ),
          ),
        db
          .update(authRecoveryLimits)
          .set({ attemptId: null, attemptExpiresAt: null })
          .where(
            and(
              eq(authRecoveryLimits.ipKey, ipKey),
              eq(authRecoveryLimits.attemptId, attemptId),
              granted,
            ),
          ),
        db.insert(loginLog).select(
          sql`SELECT ${deps.newId()}, ${userId}, ${now}, 'recovery', 'ok',
              ${input.client.deviceLabel}, ${input.client.country} WHERE ${granted}`,
        ),
      ]);
      return inserted.length === 1 ? ok(undefined) : err('conflict');
    },

    /** Phiên khôi phục còn hạn. */
    async findActiveGrant(idHash: string): Promise<{ userId: string } | null> {
      const row = await db.query.authRecoveryGrants.findFirst({
        columns: { userId: true },
        where: and(
          eq(authRecoveryGrants.idHash, idHash),
          gt(authRecoveryGrants.expiresAt, deps.now()),
        ),
      });
      return row ?? null;
    },

    /**
     * Passkey mới trong phiên khôi phục: thêm passkey, ghi sự kiện, cấp phiên thường và huỷ phiên
     * khôi phục trong một batch. Phiên khôi phục hết hạn hoặc đã dùng thì `not_found`; passkey đã có
     * thì `conflict`.
     */
    async completeRecovery(input: {
      grantIdHash: string;
      userId: string;
      credential: NewCredential;
      session: NewSession;
    }): Promise<Result<void, RepoError>> {
      const now = deps.now();
      const { grantIdHash, userId, credential: c, session: s } = input;
      const live = sql`EXISTS (
        SELECT 1 FROM ${authRecoveryGrants}
        WHERE ${authRecoveryGrants.idHash} = ${grantIdHash}
          AND ${authRecoveryGrants.userId} = ${userId}
          AND ${authRecoveryGrants.expiresAt} > ${now})`;
      // INSERT … SELECT liệt kê đủ cột theo thứ tự của bảng (Drizzle chèn vào mọi cột).
      let inserted: { id: string }[];
      try {
        [inserted] = await db.batch([
          db
            .insert(credentials)
            .select(
              sql`SELECT ${deps.newId()}, ${userId}, ${c.credentialId}, ${c.publicKey},
                ${c.signCount}, ${JSON.stringify(c.transports)}, ${c.deviceLabel},
                ${c.backedUp ? 1 : 0}, ${now}, NULL WHERE ${live}`,
            )
            .returning({ id: credentials.id }),
          db
            .insert(authSecurityEvents)
            .select(sql`SELECT ${deps.newId()}, ${userId}, ${now}, 'passkey_added' WHERE ${live}`),
          db.insert(sessions).select(
            sql`SELECT ${s.idHash}, ${userId}, ${now}, ${s.expiresAt}, ${now}, NULL,
                ${s.deviceLabel} WHERE ${live}`,
          ),
          db
            .delete(authRecoveryGrants)
            .where(
              and(
                eq(authRecoveryGrants.idHash, grantIdHash),
                eq(authRecoveryGrants.userId, userId),
              ),
            ),
        ]);
      } catch (e) {
        if (isUniqueViolation(e)) return err('conflict');
        throw e;
      }
      return inserted.length === 1 ? ok(undefined) : err('not_found');
    },

    /** Challenge gắn đúng một phiên (thường hoặc khôi phục). Dọn challenge hết hạn cùng lúc. */
    async createAccountChallenge(c: {
      challenge: string;
      purpose: AccountChallengePurpose;
      userId: string;
      owner: { session: string } | { recovery: string };
      expiresAt: string;
    }): Promise<void> {
      const now = deps.now();
      await db.batch([
        db.delete(authAccountChallenges).where(lte(authAccountChallenges.expiresAt, now)),
        db.insert(authAccountChallenges).values({
          challenge: c.challenge,
          purpose: c.purpose,
          userId: c.userId,
          sessionIdHash: 'session' in c.owner ? c.owner.session : null,
          recoveryIdHash: 'recovery' in c.owner ? c.owner.recovery : null,
          createdAt: now,
          expiresAt: c.expiresAt,
        }),
      ]);
    },

    /** Dùng challenge đúng một lần: đúng mục đích, người dùng và phiên; chưa hết hạn. */
    async consumeAccountChallenge(c: {
      challenge: string;
      purpose: AccountChallengePurpose;
      userId: string;
      owner: { session: string } | { recovery: string };
    }): Promise<Result<void, RepoError>> {
      const t = authAccountChallenges;
      const rows = await db
        .delete(t)
        .where(
          and(
            eq(t.challenge, c.challenge),
            eq(t.purpose, c.purpose),
            eq(t.userId, c.userId),
            'session' in c.owner
              ? eq(t.sessionIdHash, c.owner.session)
              : eq(t.recoveryIdHash, c.owner.recovery),
            gt(t.expiresAt, deps.now()),
          ),
        )
        .returning({ challenge: t.challenge });
      return rows.length === 1 ? ok(undefined) : err('not_found');
    },
  };
}

/** Mã khôi phục và sự kiện bảo mật của MỘT người dùng: mọi truy vấn lọc theo `userId`. */
export function userRecoveryRepo(db: Db, deps: RepoDeps, userId: string) {
  return {
    recoveryCodes: {
      /** Thay bộ mã: xoá bộ cũ (mã cũ xoá dây chuyền), thêm bộ mới và các mã, một batch. */
      async replaceSet(setId: string, codes: readonly NewRecoveryCodeRow[]): Promise<void> {
        const now = deps.now();
        const rows = codes.map((c) => ({
          id: deps.newId(),
          setId,
          userId,
          slot: c.slot,
          codeHash: c.codeHash,
          salt: c.salt,
          iterations: c.iterations,
          usedAt: null,
          createdAt: now,
        }));
        await runBatch(db, [
          db.delete(recoveryCodeSets).where(eq(recoveryCodeSets.userId, userId)),
          db.insert(recoveryCodeSets).values({ id: setId, userId, createdAt: now }),
          ...chunkRows(recoveryCodes, rows).map((part) => db.insert(recoveryCodes).values(part)),
        ]);
      },

      /** Số mã của bộ hiện hành và số mã chưa dùng. Chưa có bộ thì `null`. */
      async summary(): Promise<RecoveryCodeSummary | null> {
        const [row] = await db
          .select({
            createdAt: recoveryCodeSets.createdAt,
            total: sql<number>`count(${recoveryCodes.id})`,
            remaining: sql<number>`count(${recoveryCodes.id}) - count(${recoveryCodes.usedAt})`,
          })
          .from(recoveryCodeSets)
          .leftJoin(
            recoveryCodes,
            and(
              eq(recoveryCodes.setId, recoveryCodeSets.id),
              eq(recoveryCodes.userId, recoveryCodeSets.userId),
            ),
          )
          .where(eq(recoveryCodeSets.userId, userId))
          .groupBy(recoveryCodeSets.id);
        return row
          ? { createdAt: row.createdAt, total: Number(row.total), remaining: Number(row.remaining) }
          : null;
      },
    },

    securityEvents: {
      async record(event: SecurityEventKind): Promise<void> {
        await db
          .insert(authSecurityEvents)
          .values({ id: deps.newId(), userId, at: deps.now(), event });
      },

      async recent(limit: number): Promise<SecurityEventRecord[]> {
        return db.query.authSecurityEvents.findMany({
          columns: { id: true, at: true, event: true },
          where: eq(authSecurityEvents.userId, userId),
          orderBy: desc(authSecurityEvents.at),
          limit: Number.isInteger(limit) ? Math.min(Math.max(limit, 1), 100) : 20,
        });
      },
    },
  };
}
