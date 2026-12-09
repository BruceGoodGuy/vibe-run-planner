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
  it('có đủ bảng của T08 và auth_challenges (T06)', async () => {
    const { results } = await env.DB.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE 'd1_%' AND name <> '_cf_KV' ORDER BY name",
    ).all<{ name: string }>();
    expect(results.map((r) => r.name)).toEqual([
      'activities',
      'auth_challenges',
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
    expect(await repos.forUser('khong-co').getUser()).toBeNull();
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
    expect((await repos.authLookup.findActiveSession('h-lookup'))?.userId).toBe(aId);
  });

  it('findActiveSession bỏ phiên đã thu hồi hoặc đã hết hạn', async () => {
    const { repos, a, deps } = await twoUsers();
    await a.sessions.create({
      idHash: 'h-revoked',
      expiresAt: '2027-01-07T00:00:00.000Z',
      deviceLabel: null,
    });
    await a.sessions.revoke('h-revoked');
    expect(await repos.authLookup.findActiveSession('h-revoked')).toBeNull();

    await a.sessions.create({
      idHash: 'h-short',
      expiresAt: '2026-12-08T00:00:01.000Z',
      deviceLabel: null,
    });
    expect(await repos.authLookup.findActiveSession('h-short')).not.toBeNull();
    deps.tick(1000);
    expect(await repos.authLookup.findActiveSession('h-short')).toBeNull();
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
    expect(list.ok && list.value.map((x) => [x.signCount, x.lastUsedAt])).toEqual([
      [5, '2026-12-08T00:00:00.000Z'],
    ]);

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

  it('object thừa userId/id lúc chạy không gắn được passkey sang người khác', async () => {
    const { a, b, bId } = await twoUsers();
    // Biến (không phải literal) nên TypeScript không chặn thuộc tính thừa: đúng tình huống cần phòng.
    const forged = { ...passkey('cred-forged'), userId: bId, id: 'forged-id' };
    const c = await a.credentials.add(forged);
    if (!c.ok) throw new Error(c.error);
    expect(c.value.id).not.toBe('forged-id');
    expect(await b.credentials.list()).toEqual({ ok: true, value: [] });
    const mine = await a.credentials.list();
    expect(mine.ok && mine.value.map((x) => x.credentialId)).toEqual(['cred-forged']);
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

  it('không chạm được phiên đã thu hồi', async () => {
    const { a } = await twoUsers();
    await a.sessions.create({
      idHash: 'h-dead',
      expiresAt: '2027-01-07T00:00:00.000Z',
      deviceLabel: null,
    });
    await a.sessions.revoke('h-dead');
    expect(await a.sessions.touch('h-dead')).toEqual({ ok: false, error: 'not_found' });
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
    expect(await a.loginLog.recent(Number.NaN)).toHaveLength(2);
  });

  it('object thừa id/at lúc chạy không giả được thời điểm nhật ký', async () => {
    const { repos, a, aId } = await twoUsers();
    const forged = {
      method: 'passkey',
      result: 'ok',
      deviceLabel: null,
      country: null,
      userId: aId,
      id: 'forged',
      at: '2020-01-01T00:00:00.000Z',
    } as const;
    await repos.authLookup.logLoginAttempt(forged);
    const [row] = await a.loginLog.recent(1);
    expect(row?.at).toBe('2026-12-08T00:00:00.000Z');
    expect(row?.id).not.toBe('forged');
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

  it('nhiều mã hơn một câu INSERT chứa được (giới hạn 100 tham số của D1) vẫn lưu đủ', async () => {
    const { a } = await twoUsers();
    const many = Array.from({ length: 30 }, (_, i) => code(`hm-${i}`));
    await a.recoveryCodes.replaceAll(many);
    expect(await a.recoveryCodes.listUnused()).toHaveLength(30);
  });

  it('CHECK: iterations phải dương', async () => {
    const { a } = await twoUsers();
    await expect(
      a.recoveryCodes.replaceAll([{ codeHash: 'h', salt: 's', iterations: 0 }]),
    ).rejects.toThrow();
  });
});

describe('ràng buộc schema', () => {
  const insertPlan = (id: string, userId: string, status: string) =>
    env.DB.prepare(
      "INSERT INTO plans (id, user_id, kind, status, name, engine_version, inputs_snapshot, inputs_hash, validation, created_at) VALUES (?, ?, 'normal', ?, 'p', 1, '{}', 'h', '{}', '2026-12-08T00:00:00.000Z')",
    )
      .bind(id, userId, status)
      .run();

  it('mỗi người chỉ một plan active; active + archived và active của hai người thì được', async () => {
    const { aId, bId } = await twoUsers();
    await insertPlan('p-a1', aId, 'active');
    await insertPlan('p-a2', aId, 'archived');
    await insertPlan('p-b1', bId, 'active');
    await expect(insertPlan('p-a3', aId, 'active')).rejects.toThrow(/UNIQUE/);
  });

  it('FK ghép theo user: không trỏ được tới dòng của người khác', async () => {
    const { a, aId, bId } = await twoUsers();
    await insertPlan('p-own', aId, 'draft');
    await expect(
      env.DB.prepare(
        "INSERT INTO proposals (id, user_id, plan_id, source, diff, validation, status, created_at) VALUES ('pr-x', ?, 'p-own', 'rule', '{}', '{}', 'pending', '2026-12-08T00:00:00.000Z')",
      )
        .bind(bId)
        .run(),
    ).rejects.toThrow(/FOREIGN KEY/);
    expect(await a.getUser()).not.toBeNull();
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
