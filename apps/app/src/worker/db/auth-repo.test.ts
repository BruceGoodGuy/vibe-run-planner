import { createRepos } from '@run-planner/db';
import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { testDeps, twoUsers } from '../testing/repos';

const passkey = (credentialId: string) => ({
  credentialId,
  publicKey: 'pQECAyYgASFYIA',
  signCount: 0,
  transports: ['internal', 'hybrid'],
  deviceLabel: 'iPhone',
  backedUp: true,
});

describe('D1 · migration', () => {
  it('có đủ 17 bảng của T08', async () => {
    const { results } = await env.DB.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE 'd1_%' AND name <> '_cf_KV' ORDER BY name",
    ).all<{ name: string }>();
    expect(results.map((r) => r.name)).toEqual([
      'activities',
      'checkins',
      'credentials',
      'health_daily',
      'insights',
      'laps',
      'login_log',
      'plans',
      'profile_items',
      'proposals',
      'push_subscriptions',
      'recovery_codes',
      'sessions',
      'shoes',
      'sync_state',
      'users',
      'workouts',
    ]);
  });

  it('sessions không có cột ID thô, chỉ id_hash', async () => {
    const { results } = await env.DB.prepare('PRAGMA table_info(sessions)').all<{ name: string }>();
    const cols = results.map((r) => r.name);
    expect(cols).toContain('id_hash');
    expect(cols).not.toContain('id');
  });
});

describe('users và authLookup', () => {
  it('tạo người dùng và đọc lại qua scope của chính họ', async () => {
    const repos = createRepos(env.DB, testDeps());
    const u = await repos.authLookup.createUser('Penn');
    expect(await repos.forUser(u.id).getUser()).toEqual(u);
  });

  it('tra passkey và phiên khi chưa biết người dùng', async () => {
    const { repos, a, aId } = await twoUsers();
    const added = await a.credentials.add(passkey('cred-lookup'));
    expect(added.ok).toBe(true);
    const found = await repos.authLookup.findCredential('cred-lookup');
    expect(found.ok && found.value?.userId).toBe(aId);
    expect(await repos.authLookup.findCredential('khong-co')).toEqual({ ok: true, value: null });

    await a.sessions.create({
      idHash: 'h-lookup',
      expiresAt: '2027-01-07T00:00:00.000Z',
      deviceLabel: null,
    });
    expect((await repos.authLookup.findSession('h-lookup'))?.userId).toBe(aId);
  });
});

describe('credentials', () => {
  it('CRUD và trùng credential_id báo conflict', async () => {
    const { a, b } = await twoUsers();
    const c = await a.credentials.add(passkey('cred-1'));
    if (!c.ok) throw new Error(c.error);
    expect(c.value.transports).toEqual(['internal', 'hybrid']);
    expect(await b.credentials.add(passkey('cred-1'))).toEqual({ ok: false, error: 'conflict' });

    expect(await a.credentials.recordUse(c.value.id, 5)).toEqual({ ok: true, value: undefined });
    const list = await a.credentials.list();
    expect(list.ok && list.value.map((x) => x.signCount)).toEqual([5]);

    expect(await a.credentials.remove(c.value.id)).toEqual({ ok: true, value: undefined });
    expect(await a.credentials.list()).toEqual({ ok: true, value: [] });
  });

  it('cô lập: B không thấy, không sửa, không xoá được passkey của A', async () => {
    const { a, b } = await twoUsers();
    const c = await a.credentials.add(passkey('cred-iso'));
    if (!c.ok) throw new Error(c.error);
    expect(await b.credentials.list()).toEqual({ ok: true, value: [] });
    expect(await b.credentials.recordUse(c.value.id, 99)).toEqual({
      ok: false,
      error: 'not_found',
    });
    expect(await b.credentials.remove(c.value.id)).toEqual({ ok: false, error: 'not_found' });
    const still = await a.credentials.list();
    expect(still.ok && still.value[0]?.signCount).toBe(0);
  });

  it('transports hỏng trong DB thì báo corrupt_row, không throw', async () => {
    const { a, aId } = await twoUsers();
    await env.DB.prepare(
      "INSERT INTO credentials (id, user_id, credential_id, public_key, transports, created_at) VALUES ('bad', ?, 'cred-bad', 'x', '{not json', '2026-12-08T00:00:00.000Z')",
    )
      .bind(aId)
      .run();
    expect(await a.credentials.list()).toEqual({ ok: false, error: 'corrupt_row' });
  });
});

describe('sessions', () => {
  it('tạo, chạm, thu hồi, thu hồi tất cả', async () => {
    const { a, deps } = await twoUsers();
    const s = await a.sessions.create({
      idHash: 'h1',
      expiresAt: '2027-01-07T00:00:00.000Z',
      deviceLabel: 'iPhone',
    });
    expect(s.lastSeenAt).toBe('2026-12-08T00:00:00.000Z');
    deps.tick(60_000);
    expect(await a.sessions.touch('h1')).toEqual({ ok: true, value: undefined });
    await a.sessions.create({
      idHash: 'h2',
      expiresAt: '2027-01-07T00:00:00.000Z',
      deviceLabel: null,
    });

    expect(await a.sessions.revoke('h1')).toEqual({ ok: true, value: undefined });
    expect(await a.sessions.revoke('h1')).toEqual({ ok: false, error: 'not_found' });
    expect(await a.sessions.revokeAll()).toBe(1);
    const list = await a.sessions.list();
    expect(list.every((x) => x.revokedAt !== null)).toBe(true);
  });

  it('cô lập: B không chạm, không thu hồi được phiên của A', async () => {
    const { a, b } = await twoUsers();
    await a.sessions.create({
      idHash: 'h-iso',
      expiresAt: '2027-01-07T00:00:00.000Z',
      deviceLabel: null,
    });
    expect(await b.sessions.touch('h-iso')).toEqual({ ok: false, error: 'not_found' });
    expect(await b.sessions.revoke('h-iso')).toEqual({ ok: false, error: 'not_found' });
    expect(await b.sessions.revokeAll()).toBe(0);
    expect(await b.sessions.list()).toEqual([]);
    expect((await a.sessions.list())[0]?.revokedAt).toBeNull();
  });
});

describe('login_log', () => {
  it('ghi lần thử (có hoặc chưa có người dùng), mỗi người chỉ đọc nhật ký của mình', async () => {
    const { repos, a, b, aId, deps } = await twoUsers();
    const attempt = { method: 'passkey', deviceLabel: 'iPhone', country: 'VN' } as const;
    await repos.authLookup.logLoginAttempt({ ...attempt, userId: aId, result: 'fail' });
    deps.tick(1000);
    await repos.authLookup.logLoginAttempt({ ...attempt, userId: aId, result: 'ok' });
    await repos.authLookup.logLoginAttempt({ ...attempt, userId: null, result: 'fail' });

    const recent = await a.loginLog.recent(10);
    expect(recent.map((r) => r.result)).toEqual(['ok', 'fail']);
    expect(await b.loginLog.recent(10)).toEqual([]);
  });
});

describe('recovery_codes', () => {
  const code = (h: string) => ({ codeHash: h, salt: 's', iterations: 100_000 });

  it('thay toàn bộ, liệt kê mã chưa dùng, mỗi mã chỉ dùng được một lần', async () => {
    const { a } = await twoUsers();
    await a.recoveryCodes.replaceAll([code('h1'), code('h2')]);
    const unused = await a.recoveryCodes.listUnused();
    expect(unused.map((c) => c.codeHash).toSorted()).toEqual(['h1', 'h2']);

    const first = unused[0];
    if (!first) throw new Error('thiếu mã');
    expect(await a.recoveryCodes.markUsed(first.id)).toEqual({ ok: true, value: undefined });
    expect(await a.recoveryCodes.markUsed(first.id)).toEqual({ ok: false, error: 'not_found' });
    expect(await a.recoveryCodes.listUnused()).toHaveLength(1);

    await a.recoveryCodes.replaceAll([code('h3')]);
    expect((await a.recoveryCodes.listUnused()).map((c) => c.codeHash)).toEqual(['h3']);
  });

  it('cô lập: B không thấy, không dùng được mã của A', async () => {
    const { a, b } = await twoUsers();
    await a.recoveryCodes.replaceAll([code('ha')]);
    const [mine] = await a.recoveryCodes.listUnused();
    if (!mine) throw new Error('thiếu mã');
    expect(await b.recoveryCodes.listUnused()).toEqual([]);
    expect(await b.recoveryCodes.markUsed(mine.id)).toEqual({ ok: false, error: 'not_found' });
    await b.recoveryCodes.replaceAll([]);
    expect(await a.recoveryCodes.listUnused()).toHaveLength(1);
  });

  it('CHECK: iterations phải dương', async () => {
    const { a } = await twoUsers();
    await expect(
      a.recoveryCodes.replaceAll([{ codeHash: 'h', salt: 's', iterations: 0 }]),
    ).rejects.toThrow();
  });
});

describe('xoá người dùng', () => {
  it('xoá dây chuyền mọi dữ liệu của người đó', async () => {
    const { a, aId } = await twoUsers();
    await a.credentials.add(passkey('cred-cascade'));
    await a.sessions.create({
      idHash: 'h-cascade',
      expiresAt: '2027-01-07T00:00:00.000Z',
      deviceLabel: null,
    });
    await env.DB.prepare('DELETE FROM users WHERE id = ?').bind(aId).run();
    expect(await a.credentials.list()).toEqual({ ok: true, value: [] });
    expect(await a.sessions.list()).toEqual([]);
  });
});
