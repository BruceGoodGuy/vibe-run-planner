import { ProposalsSchema } from '@run-planner/contracts';
import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { createApp, realDeps } from '../../index';
import { fakeEnv, ORIGIN, url } from '../../testing/fake-env';

const now = '2026-12-17T03:00:00.000Z';
const app = createApp({ ...realDeps(), clock: { nowMs: () => Date.parse(now) } });

function call(path: string, cookie: string, method: 'GET' | 'POST' = 'GET', test = false) {
  return app.request(
    url(path),
    { method, headers: { Origin: ORIGIN, Cookie: cookie } },
    fakeEnv({ DB: env.DB, ...(test ? { ENV: 'test' } : {}) }),
  );
}

async function owner() {
  const signed = await app.request(
    url('/api/__test__/session'),
    { method: 'POST', headers: { Origin: ORIGIN } },
    fakeEnv({ ENV: 'test', DB: env.DB }),
  );
  return signed.headers.get('Set-Cookie')!.split(';')[0]!;
}

async function withProposal() {
  const cookie = await owner();
  const seeded = await call('/api/__test__/pain-proposal', cookie, 'POST', true);
  expect(seeded.status, await seeded.clone().text()).toBe(200);
  const list = ProposalsSchema.parse(await (await call('/api/proposals', cookie)).json());
  expect(list.pending).toHaveLength(1);
  return { cookie, proposal: list.pending[0]! };
}

describe('Hộp thư đề xuất (T28)', () => {
  it('liệt kê đề xuất đau 2 buổi với trước/sau và kết quả kiểm tra plan', async () => {
    const { proposal } = await withProposal();
    expect(proposal).toMatchObject({
      source: 'rule',
      kind: 'pain_skip_hard',
      painLocations: ['knee'],
      approvable: true,
      failedRules: [],
      after: { kind: 'easy', title: 'Chạy nhẹ thay bài nặng' },
    });
    expect(proposal.before).not.toBeNull();
    expect(proposal.before?.date).toBe(proposal.after?.date);
  });

  it('duyệt thì áp dụng vào plan và chuyển sang đã xử lý; duyệt lại báo đã xử lý', async () => {
    const { cookie, proposal } = await withProposal();
    const res = await call(`/api/proposals/${proposal.id}/approve`, cookie, 'POST');
    expect(res.status, await res.clone().text()).toBe(200);
    const list = ProposalsSchema.parse(await res.json());
    expect(list.pending).toHaveLength(0);
    expect(list.decided[0]).toMatchObject({ id: proposal.id, status: 'applied' });
    expect((await call(`/api/proposals/${proposal.id}/approve`, cookie, 'POST')).status).toBe(409);
  });

  it('từ chối không đổi plan', async () => {
    const { cookie, proposal } = await withProposal();
    const res = await call(`/api/proposals/${proposal.id}/reject`, cookie, 'POST');
    const list = ProposalsSchema.parse(await res.json());
    expect(list.decided[0]).toMatchObject({ id: proposal.id, status: 'rejected' });
  });

  it('không qua kiểm tra plan thì không duyệt được', async () => {
    const { cookie, proposal } = await withProposal();
    await env.DB.prepare("UPDATE proposals SET validation = '{}' WHERE id = ?")
      .bind(proposal.id)
      .run();
    const list = ProposalsSchema.parse(await (await call('/api/proposals', cookie)).json());
    expect(list.pending[0]?.approvable).toBe(false);
    expect((await call(`/api/proposals/${proposal.id}/approve`, cookie, 'POST')).status).toBe(409);
  });

  it('người khác không thấy và không duyệt được', async () => {
    const { proposal } = await withProposal();
    const bob = await owner();
    expect(ProposalsSchema.parse(await (await call('/api/proposals', bob)).json()).pending).toEqual(
      [],
    );
    expect((await call(`/api/proposals/${proposal.id}/approve`, bob, 'POST')).status).toBe(404);
    expect((await call(`/api/proposals/${proposal.id}/reject`, bob, 'POST')).status).toBe(404);
  });
});
