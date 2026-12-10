import type { RecoveryLimitPolicy } from '@run-planner/db';
import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { twoUsers } from '../testing/repos';

const MIN = 60 * 1000;
const POLICY: RecoveryLimitPolicy = {
  maxFails: 5,
  windowMs: 15 * MIN,
  lockMs: 15 * MIN,
  attemptMs: 30 * 1000,
};

const codeRow = (slot: number, h = `h${slot}`) => ({
  slot,
  codeHash: h,
  salt: 's',
  iterations: 10_000,
});
const tenCodes = () => Array.from({ length: 10 }, (_, i) => codeRow(i + 1));
const newSetId = () => crypto.randomUUID().replace(/-/g, '').slice(0, 16).toUpperCase();
const set_set1aaaaaaaaaaaa = newSetId();
const set_set2aaaaaaaaaaaa = newSetId();
const set_setaaaaaaaaaaaaa = newSetId();
const set_setbaaaaaaaaaaaa = newSetId();
const set_setcaaaaaaaaaaaa = newSetId();
const set_setdaaaaaaaaaaaa = newSetId();
const set_seteaaaaaaaaaaaa = newSetId();
const set_setnewaaaaaaaaaa = newSetId();
const ip = () => `ip-${crypto.randomUUID()}`;
const attempt = () => crypto.randomUUID();
const client = { deviceLabel: 'iPhone', country: 'VN' };

const passkey = (credentialId: string) => ({
  credentialId,
  publicKey: 'pQECAyYgASFYIA',
  signCount: 0,
  transports: ['internal'],
  deviceLabel: 'iPhone mới',
  backedUp: true,
});

describe('recovery_code_sets và recovery_codes', () => {
  it('thay bộ mã: bộ cũ và mã cũ biến mất, tóm tắt đếm mã chưa dùng', async () => {
    const { repos, a, aId } = await twoUsers();
    expect(await a.recoveryCodes.summary()).toBeNull();
    await a.recoveryCodes.replaceSet(set_set1aaaaaaaaaaaa, tenCodes());
    expect(await a.recoveryCodes.summary()).toEqual({
      total: 10,
      remaining: 10,
      createdAt: '2026-12-08T00:00:00.000Z',
    });
    const old = await repos.authLookup.recovery.findCode(set_set1aaaaaaaaaaaa, 3);
    expect(old).toMatchObject({ userId: aId, codeHash: 'h3', usedAt: null });

    await a.recoveryCodes.replaceSet(set_set2aaaaaaaaaaaa, tenCodes());
    expect(await repos.authLookup.recovery.findCode(set_set1aaaaaaaaaaaa, 3)).toBeNull();
    expect(await repos.authLookup.recovery.findCode(set_set2aaaaaaaaaaaa, 3)).not.toBeNull();
  });

  it('cô lập: bộ mã của B không đụng tới bộ của A', async () => {
    const { a, b } = await twoUsers();
    await a.recoveryCodes.replaceSet(set_setaaaaaaaaaaaaa, tenCodes());
    await b.recoveryCodes.replaceSet(set_setbaaaaaaaaaaaa, tenCodes());
    expect(await a.recoveryCodes.summary()).toMatchObject({ remaining: 10 });
    expect(await b.recoveryCodes.summary()).toMatchObject({ remaining: 10 });
  });

  it('CHECK: slot 1–10, iterations dương, slot không trùng trong bộ', async () => {
    const { a } = await twoUsers();
    await expect(a.recoveryCodes.replaceSet(set_setcaaaaaaaaaaaa, [codeRow(11)])).rejects.toThrow();
    await expect(
      a.recoveryCodes.replaceSet(set_setdaaaaaaaaaaaa, [{ ...codeRow(1), iterations: 0 }]),
    ).rejects.toThrow();
    await expect(
      a.recoveryCodes.replaceSet(set_seteaaaaaaaaaaaa, [codeRow(1), codeRow(1)]),
    ).rejects.toThrow();
    // Batch lỗi thì rollback: bộ mã không đổi.
    expect(await a.recoveryCodes.summary()).toBeNull();
  });
});

describe('auth_recovery_limits · giữ chỗ và đếm lần sai', () => {
  it('một IP chỉ giữ được một chỗ; chỗ hết hạn thì lượt mới thay được', async () => {
    const { repos, deps } = await twoUsers();
    const r = repos.authLookup.recovery;
    const key = ip();
    const first = attempt();
    expect((await r.reserveAttempt(key, first, POLICY)).ok).toBe(true);
    expect(await r.reserveAttempt(key, attempt(), POLICY)).toEqual({
      ok: false,
      error: { kind: 'busy' },
    });
    deps.tick(30 * 1000);
    const second = attempt();
    expect((await r.reserveAttempt(key, second, POLICY)).ok).toBe(true);
    // Lượt cũ đã mất chỗ: không chốt được kết quả.
    expect(await r.failAttempt(key, first, POLICY)).toEqual({ ok: false, error: 'not_found' });
    expect((await r.failAttempt(key, second, POLICY)).ok).toBe(true);
  });

  it('10 lượt cùng lúc cùng IP: đúng một lượt giữ được chỗ', async () => {
    const { repos } = await twoUsers();
    const key = ip();
    const results = await Promise.all(
      Array.from({ length: 10 }, () =>
        repos.authLookup.recovery.reserveAttempt(key, attempt(), POLICY),
      ),
    );
    expect(results.filter((x) => x.ok)).toHaveLength(1);
  });

  it('sai lần 4 chưa khoá, lần 5 khoá đúng 15 phút kể từ lần sai cuối, hết khoá thì đếm lại', async () => {
    const { repos, deps } = await twoUsers();
    const r = repos.authLookup.recovery;
    const key = ip();
    // Mỗi lượt sai cách nhau 1 phút: 00:00, 00:01, … 00:04.
    const fail = async () => {
      const id = attempt();
      const reserved = await r.reserveAttempt(key, id, POLICY);
      const res = reserved.ok ? await r.failAttempt(key, id, POLICY) : reserved;
      deps.tick(MIN);
      return res;
    };
    for (let i = 1; i <= 4; i++) {
      expect(await fail()).toEqual({ ok: true, value: { lockedUntil: null } });
    }
    // Lần thứ 5 lúc 00:04 → khoá tới 00:19.
    expect(await fail()).toEqual({ ok: true, value: { lockedUntil: '2026-12-08T00:19:00.000Z' } });
    // Lần thứ 6 (00:05) bị chặn trước khi thử, không gia hạn khoá.
    expect(await r.reserveAttempt(key, attempt(), POLICY)).toEqual({
      ok: false,
      error: { kind: 'locked', lockedUntil: '2026-12-08T00:19:00.000Z' },
    });
    deps.tick(14 * MIN - 1); // 00:18:59.999
    expect((await r.reserveAttempt(key, attempt(), POLICY)).ok).toBe(false);
    deps.tick(1); // 00:19:00.000
    const id = attempt();
    expect((await r.reserveAttempt(key, id, POLICY)).ok).toBe(true);
    expect(await r.failAttempt(key, id, POLICY)).toEqual({
      ok: true,
      value: { lockedUntil: null },
    });
  });

  it('lần sai ở hai bên ranh giới cửa sổ 15 phút thuộc hai cửa sổ', async () => {
    const { repos, deps } = await twoUsers();
    const r = repos.authLookup.recovery;
    const key = ip();
    const failNow = async () => {
      const id = attempt();
      expect((await r.reserveAttempt(key, id, POLICY)).ok).toBe(true);
      return r.failAttempt(key, id, POLICY);
    };
    for (let i = 0; i < 4; i++) await failNow(); // 4 lần lúc 00:00 mở cửa sổ
    deps.tick(15 * MIN); // đúng hết cửa sổ
    expect(await failNow()).toEqual({ ok: true, value: { lockedUntil: null } });
  });

  it('khoá một IP không ảnh hưởng IP khác', async () => {
    const { repos } = await twoUsers();
    const r = repos.authLookup.recovery;
    const key = ip();
    for (let i = 0; i < 5; i++) {
      const id = attempt();
      await r.reserveAttempt(key, id, POLICY);
      await r.failAttempt(key, id, POLICY);
    }
    expect((await r.reserveAttempt(key, attempt(), POLICY)).ok).toBe(false);
    expect((await r.reserveAttempt(ip(), attempt(), POLICY)).ok).toBe(true);
  });

  it('trả chỗ khi lỗi hạ tầng giữ nguyên bộ đếm', async () => {
    const { repos } = await twoUsers();
    const r = repos.authLookup.recovery;
    const key = ip();
    for (let i = 0; i < 4; i++) {
      const id = attempt();
      await r.reserveAttempt(key, id, POLICY);
      await r.failAttempt(key, id, POLICY);
    }
    const id = attempt();
    await r.reserveAttempt(key, id, POLICY);
    await r.releaseAttempt(key, id);
    const next = attempt();
    expect((await r.reserveAttempt(key, next, POLICY)).ok).toBe(true);
    expect((await r.failAttempt(key, next, POLICY)).ok && 'locked').toBe('locked');
  });
});

describe('redeemCode và completeRecovery', () => {
  async function ready() {
    const t = await twoUsers();
    const setId = newSetId();
    await t.a.recoveryCodes.replaceSet(setId, tenCodes());
    const code = await t.repos.authLookup.recovery.findCode(setId, 1);
    if (!code) throw new Error('thiếu mã');
    return { ...t, code, setId };
  }

  it('mã đúng: cấp phiên khôi phục, mã thành đã dùng, nhật ký ok, IP giữ bộ đếm', async () => {
    const { repos, a, aId, code } = await ready();
    const r = repos.authLookup.recovery;
    const key = ip();
    const failed = attempt();
    await r.reserveAttempt(key, failed, POLICY);
    await r.failAttempt(key, failed, POLICY);
    const id = attempt();
    await r.reserveAttempt(key, id, POLICY);
    const res = await r.redeemCode({
      ipKey: key,
      attemptId: id,
      codeId: code.id,
      userId: aId,
      grantIdHash: 'g'.repeat(64),
      grantExpiresAt: '2026-12-08T00:05:00.000Z',
      client,
    });
    expect(res).toEqual({ ok: true, value: undefined });
    expect(await r.findActiveGrant('g'.repeat(64))).toEqual({ userId: aId });
    expect(await a.recoveryCodes.summary()).toMatchObject({ remaining: 9 });
    expect((await a.loginLog.recent(1))[0]).toMatchObject({ method: 'recovery', result: 'ok' });
    // Chỗ đã trả, lần sai trước vẫn được tính.
    const row = await env.DB.prepare(
      'SELECT fail_count, attempt_id FROM auth_recovery_limits WHERE ip_key = ?',
    )
      .bind(key)
      .first();
    expect(row).toEqual({ fail_count: 1, attempt_id: null });
  });

  it('mã đã dùng, lượt mất chỗ, hay hai IP cùng một mã: chỉ cấp một phiên', async () => {
    const { repos, aId, code, setId } = await ready();
    const r = repos.authLookup.recovery;
    const redeem = async (key: string, id: string, grant: string) =>
      r.redeemCode({
        ipKey: key,
        attemptId: id,
        codeId: code.id,
        userId: aId,
        grantIdHash: grant,
        grantExpiresAt: '2026-12-08T00:05:00.000Z',
        client,
      });
    const [k1, k2, i1, i2] = [ip(), ip(), attempt(), attempt()];
    await r.reserveAttempt(k1, i1, POLICY);
    await r.reserveAttempt(k2, i2, POLICY);
    const results = await Promise.all([
      redeem(k1, i1, '1'.repeat(64)),
      redeem(k2, i2, '2'.repeat(64)),
    ]);
    expect(results.filter((x) => x.ok)).toHaveLength(1);
    expect(results.filter((x) => !x.ok)).toEqual([{ ok: false, error: 'conflict' }]);

    // Lượt không giữ chỗ không cấp phiên dù mã còn.
    const other = await r.findCode(setId, 2);
    if (!other) throw new Error('thiếu mã');
    const res = await r.redeemCode({
      ipKey: ip(),
      attemptId: attempt(),
      codeId: other.id,
      userId: aId,
      grantIdHash: '3'.repeat(64),
      grantExpiresAt: '2026-12-08T00:05:00.000Z',
      client,
    });
    expect(res).toEqual({ ok: false, error: 'conflict' });
    expect(await r.findActiveGrant('3'.repeat(64))).toBeNull();
  });

  it('bộ mã bị thay trong lúc xác minh: mã cũ không cấp phiên', async () => {
    const { repos, a, aId, code } = await ready();
    const r = repos.authLookup.recovery;
    const [key, id] = [ip(), attempt()];
    await r.reserveAttempt(key, id, POLICY);
    await a.recoveryCodes.replaceSet(set_setnewaaaaaaaaaa, tenCodes());
    const res = await r.redeemCode({
      ipKey: key,
      attemptId: id,
      codeId: code.id,
      userId: aId,
      grantIdHash: '4'.repeat(64),
      grantExpiresAt: '2026-12-08T00:05:00.000Z',
      client,
    });
    expect(res).toEqual({ ok: false, error: 'conflict' });
    expect(await a.loginLog.recent(5)).toEqual([]);
  });

  it('passkey mới trong phiên khôi phục: thêm passkey, sự kiện, phiên thường; phiên khôi phục hết', async () => {
    const { repos, a, aId, code, deps } = await ready();
    const r = repos.authLookup.recovery;
    const [key, id, grant] = [ip(), attempt(), '5'.repeat(64)];
    await r.reserveAttempt(key, id, POLICY);
    await r.redeemCode({
      ipKey: key,
      attemptId: id,
      codeId: code.id,
      userId: aId,
      grantIdHash: grant,
      grantExpiresAt: '2026-12-08T00:05:00.000Z',
      client,
    });
    const done = await r.completeRecovery({
      grantIdHash: grant,
      userId: aId,
      credential: passkey('cred-recover'),
      session: {
        idHash: 's'.repeat(64),
        expiresAt: '2027-01-07T00:00:00.000Z',
        deviceLabel: 'iPhone',
      },
    });
    expect(done).toEqual({ ok: true, value: undefined });
    expect(await r.findActiveGrant(grant)).toBeNull();
    expect(await repos.authLookup.findActiveSession('s'.repeat(64))).toMatchObject({ userId: aId });
    expect((await a.securityEvents.recent(5)).map((e) => e.event)).toEqual(['passkey_added']);

    // Dùng lại phiên khôi phục đã hết: không thêm gì.
    deps.tick(1);
    const again = await r.completeRecovery({
      grantIdHash: grant,
      userId: aId,
      credential: passkey('cred-recover-2'),
      session: { idHash: 't'.repeat(64), expiresAt: '2027-01-07T00:00:00.000Z', deviceLabel: null },
    });
    expect(again).toEqual({ ok: false, error: 'not_found' });
    expect(await repos.authLookup.findActiveSession('t'.repeat(64))).toBeNull();
  });

  it('phiên khôi phục hết hạn sau 5 phút', async () => {
    const { repos, aId, code, deps } = await ready();
    const r = repos.authLookup.recovery;
    const [key, id, grant] = [ip(), attempt(), '6'.repeat(64)];
    await r.reserveAttempt(key, id, POLICY);
    await r.redeemCode({
      ipKey: key,
      attemptId: id,
      codeId: code.id,
      userId: aId,
      grantIdHash: grant,
      grantExpiresAt: '2026-12-08T00:05:00.000Z',
      client,
    });
    deps.tick(5 * MIN);
    expect(await r.findActiveGrant(grant)).toBeNull();
    const done = await r.completeRecovery({
      grantIdHash: grant,
      userId: aId,
      credential: passkey('cred-late'),
      session: { idHash: 'u'.repeat(64), expiresAt: '2027-01-07T00:00:00.000Z', deviceLabel: null },
    });
    expect(done).toEqual({ ok: false, error: 'not_found' });
  });
});

describe('auth_account_challenges', () => {
  it('chỉ dùng một lần, đúng mục đích, đúng người và đúng phiên', async () => {
    const { repos, a, aId, bId } = await twoUsers();
    const r = repos.authLookup.recovery;
    await a.sessions.create({
      idHash: 'a'.repeat(64),
      expiresAt: '2027-01-01T00:00:00.000Z',
      deviceLabel: null,
    });
    await a.sessions.create({
      idHash: 'c'.repeat(64),
      expiresAt: '2027-01-01T00:00:00.000Z',
      deviceLabel: null,
    });
    const base = { challenge: 'ch-1', userId: aId, owner: { session: 'a'.repeat(64) } } as const;
    await r.createAccountChallenge({
      ...base,
      purpose: 'add_passkey',
      expiresAt: '2026-12-08T00:05:00.000Z',
    });
    expect((await r.consumeAccountChallenge({ ...base, purpose: 'remove_passkey' })).ok).toBe(
      false,
    );
    expect(
      (await r.consumeAccountChallenge({ ...base, userId: bId, purpose: 'add_passkey' })).ok,
    ).toBe(false);
    expect(
      (
        await r.consumeAccountChallenge({
          ...base,
          owner: { session: 'c'.repeat(64) },
          purpose: 'add_passkey',
        })
      ).ok,
    ).toBe(false);
    expect((await r.consumeAccountChallenge({ ...base, purpose: 'add_passkey' })).ok).toBe(true);
    expect((await r.consumeAccountChallenge({ ...base, purpose: 'add_passkey' })).ok).toBe(false);
  });

  it('hết hạn thì bị từ chối; phiên của người khác vướng FK', async () => {
    const { repos, a, aId, bId, deps } = await twoUsers();
    const r = repos.authLookup.recovery;
    await a.sessions.create({
      idHash: 'd'.repeat(64),
      expiresAt: '2027-01-01T00:00:00.000Z',
      deviceLabel: null,
    });
    const base = { challenge: 'ch-2', userId: aId, owner: { session: 'd'.repeat(64) } } as const;
    await r.createAccountChallenge({
      ...base,
      purpose: 'replace_recovery',
      expiresAt: '2026-12-08T00:05:00.000Z',
    });
    deps.tick(5 * MIN);
    expect((await r.consumeAccountChallenge({ ...base, purpose: 'replace_recovery' })).ok).toBe(
      false,
    );
    await expect(
      r.createAccountChallenge({
        challenge: 'ch-3',
        purpose: 'add_passkey',
        userId: bId,
        owner: { session: 'd'.repeat(64) },
        expiresAt: '2026-12-08T00:20:00.000Z',
      }),
    ).rejects.toThrow();
  });

  it('CHECK: recover_passkey phải gắn phiên khôi phục', async () => {
    const { repos, a, aId } = await twoUsers();
    await a.sessions.create({
      idHash: 'e'.repeat(64),
      expiresAt: '2027-01-01T00:00:00.000Z',
      deviceLabel: null,
    });
    await expect(
      repos.authLookup.recovery.createAccountChallenge({
        challenge: 'ch-4',
        purpose: 'recover_passkey',
        userId: aId,
        owner: { session: 'e'.repeat(64) },
        expiresAt: '2026-12-08T00:05:00.000Z',
      }),
    ).rejects.toThrow();
  });
});

describe('sự kiện bảo mật', () => {
  it('thêm passkey ghi passkey_added; sự kiện cô lập theo người dùng', async () => {
    const { a, b } = await twoUsers();
    await a.credentials.add(passkey('cred-event'));
    await a.securityEvents.record('email_failed');
    expect((await a.securityEvents.recent(10)).map((e) => e.event).toSorted()).toEqual([
      'email_failed',
      'passkey_added',
    ]);
    expect(await b.securityEvents.recent(10)).toEqual([]);
  });

  it('CHECK: login_log chỉ nhận method và result đã định', async () => {
    const { aId } = await twoUsers();
    await expect(
      env.DB.prepare(
        "INSERT INTO login_log (id, user_id, at, method, result) VALUES ('x', ?, '2026-12-08T00:00:00.000Z', 'recovery', 'email_failed')",
      )
        .bind(aId)
        .run(),
    ).rejects.toThrow();
  });
});
