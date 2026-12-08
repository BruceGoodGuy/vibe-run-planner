import { createRepos } from '@run-planner/db';
import { resetAllUsers } from '@run-planner/db/testing';
import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import { testDeps } from '../testing/repos';

// Thiết lập lần đầu cần bảng users trống; D1 local chỉ cô lập theo file, không theo test.
beforeEach(() => resetAllUsers(env.DB));

const passkey = (credentialId: string) => ({
  credentialId,
  publicKey: 'pQECAyYgASFYIA',
  signCount: 0,
  transports: ['internal'],
  deviceLabel: 'iPhone',
  backedUp: true,
});
const session = (idHash: string) => ({
  idHash,
  expiresAt: '2027-01-07T00:00:00.000Z',
  deviceLabel: null,
});

describe('auth_challenges', () => {
  it('dùng đúng một lần; sai mục đích, sai người hay hết hạn thì not_found', async () => {
    const deps = testDeps();
    const { authLookup } = createRepos(env.DB, deps);
    const exp = '2026-12-08T00:05:00.000Z';
    await authLookup.createChallenge({
      challenge: 'c1',
      purpose: 'add',
      userId: 'u1',
      expiresAt: exp,
    });
    expect(await authLookup.consumeChallenge({ challenge: 'c1', purpose: 'login' })).toEqual({
      ok: false,
      error: 'not_found',
    });
    expect(
      await authLookup.consumeChallenge({ challenge: 'c1', purpose: 'add', userId: 'u2' }),
    ).toEqual({ ok: false, error: 'not_found' });
    expect(
      await authLookup.consumeChallenge({ challenge: 'c1', purpose: 'add', userId: 'u1' }),
    ).toEqual({ ok: true, value: { userId: 'u1' } });
    expect(
      await authLookup.consumeChallenge({ challenge: 'c1', purpose: 'add', userId: 'u1' }),
    ).toEqual({ ok: false, error: 'not_found' });

    await authLookup.createChallenge({
      challenge: 'c2',
      purpose: 'login',
      userId: null,
      expiresAt: exp,
    });
    deps.tick(5 * 60 * 1000);
    expect(await authLookup.consumeChallenge({ challenge: 'c2', purpose: 'login' })).toEqual({
      ok: false,
      error: 'not_found',
    });
  });

  it('hai request cùng challenge song song: chỉ một cái qua', async () => {
    const { authLookup } = createRepos(env.DB, testDeps());
    await authLookup.createChallenge({
      challenge: 'race',
      purpose: 'login',
      userId: null,
      expiresAt: '2026-12-08T00:05:00.000Z',
    });
    const results = await Promise.all(
      [1, 2, 3].map(() => authLookup.consumeChallenge({ challenge: 'race', purpose: 'login' })),
    );
    expect(results.filter((r) => r.ok)).toHaveLength(1);
  });

  it('tạo challenge mới thì dọn challenge đã hết hạn', async () => {
    const deps = testDeps();
    const { authLookup } = createRepos(env.DB, deps);
    await authLookup.createChallenge({
      challenge: 'old',
      purpose: 'login',
      userId: null,
      expiresAt: '2026-12-08T00:00:01.000Z',
    });
    deps.tick(2000);
    await authLookup.createChallenge({
      challenge: 'new',
      purpose: 'login',
      userId: null,
      expiresAt: '2026-12-08T00:05:00.000Z',
    });
    const { results } = await env.DB.prepare('SELECT challenge FROM auth_challenges').all<{
      challenge: string;
    }>();
    expect(results.map((r) => r.challenge)).toEqual(['new']);
  });

  it('CHECK: mục đích lạ bị từ chối', async () => {
    await expect(
      env.DB.prepare(
        "INSERT INTO auth_challenges (challenge, purpose, created_at, expires_at) VALUES ('x', 'admin', 'a', 'b')",
      ).run(),
    ).rejects.toThrow(/CHECK/);
  });
});

describe('bootstrapFirstUser', () => {
  it('tạo user + passkey + phiên khi chưa có ai; lần sau conflict và không để lại gì', async () => {
    const repos = createRepos(env.DB, testDeps());
    const { authLookup } = repos;
    expect(await authLookup.hasUsers()).toBe(false);
    const first = await authLookup.bootstrapFirstUser({
      userId: 'u-first',
      displayName: 'Penn',
      credential: passkey('cred-1'),
      session: session('h-1'),
    });
    expect(first).toMatchObject({ ok: true, value: { id: 'u-first', displayName: 'Penn' } });
    expect(await authLookup.hasUsers()).toBe(true);
    expect((await authLookup.findActiveSession('h-1'))?.userId).toBe('u-first');

    const second = await authLookup.bootstrapFirstUser({
      userId: 'u-second',
      displayName: 'Lạ',
      credential: passkey('cred-2'),
      session: session('h-2'),
    });
    expect(second).toEqual({ ok: false, error: 'conflict' });
    expect(await repos.forUser('u-second').getUser()).toBeNull();
    expect(await authLookup.findCredential('cred-2')).toEqual({ ok: true, value: null });
    expect(await authLookup.findActiveSession('h-2')).toBeNull();
  });

  it('hai lần thiết lập song song: đúng một người dùng được tạo', async () => {
    const { authLookup } = createRepos(env.DB, testDeps());
    const results = await Promise.all(
      [1, 2, 3].map((i) =>
        authLookup.bootstrapFirstUser({
          userId: `u-${i}`,
          displayName: `P${i}`,
          credential: passkey(`cred-${i}`),
          session: session(`h-${i}`),
        }),
      ),
    );
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    const n = await env.DB.prepare('SELECT count(*) AS n FROM users').first<{ n: number }>();
    expect(n?.n).toBe(1);
  });
});

describe('phiên và passkey cho màn Bảo mật', () => {
  it('listActive bỏ phiên thu hồi/hết hạn; revokeOthers giữ phiên hiện tại', async () => {
    const deps = testDeps();
    const repos = createRepos(env.DB, deps);
    const { authLookup } = repos;
    const u = await authLookup.createUser('A');
    const me = repos.forUser(u.id);
    await me.sessions.create(session('cur'));
    await me.sessions.create(session('other'));
    await me.sessions.create({ ...session('short'), expiresAt: '2026-12-08T00:00:01.000Z' });
    deps.tick(2000);
    expect((await me.sessions.listActive()).map((s) => s.idHash).sort()).toEqual(['cur', 'other']);
    expect(await me.sessions.revokeOthers('cur')).toBe(1);
    expect((await me.sessions.listActive()).map((s) => s.idHash)).toEqual(['cur']);
  });

  it('removeUnlessLast: không xoá passkey cuối; passkey người khác thì not_found', async () => {
    const repos = createRepos(env.DB, testDeps());
    const { authLookup } = repos;
    const a = repos.forUser((await authLookup.createUser('A')).id);
    const b = repos.forUser((await authLookup.createUser('B')).id);
    const p1 = await a.credentials.add(passkey('p1'));
    const p2 = await a.credentials.add(passkey('p2'));
    if (!p1.ok || !p2.ok) throw new Error('add lỗi');
    expect(await b.credentials.removeUnlessLast(p1.value.id)).toEqual({
      ok: false,
      error: 'not_found',
    });
    expect(await a.credentials.removeUnlessLast(p1.value.id)).toEqual({
      ok: true,
      value: undefined,
    });
    expect(await a.credentials.removeUnlessLast(p2.value.id)).toEqual({
      ok: false,
      error: 'conflict',
    });
    const list = await a.credentials.list();
    expect(list.ok && list.value).toHaveLength(1);
  });
});
