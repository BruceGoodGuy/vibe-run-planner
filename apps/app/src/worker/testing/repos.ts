// Chỉ dùng trong test: repo trên D1 local với giờ và id tất định.
import { createRepos, type RepoDeps } from '@run-planner/db';
import { env } from 'cloudflare:workers';

export function testDeps(
  start = '2026-12-08T00:00:00.000Z',
): RepoDeps & { tick(ms: number): void } {
  let t = Date.parse(start);
  return {
    now: () => new Date(t).toISOString(),
    newId: () => crypto.randomUUID(),
    tick(ms: number) {
      t += ms;
    },
  };
}

/** Repo và hai người dùng mới (A, B) để kiểm cô lập dữ liệu. */
export async function twoUsers() {
  const deps = testDeps();
  const repos = createRepos(env.DB, deps);
  const a = await repos.authLookup.createUser('A');
  const b = await repos.authLookup.createUser('B');
  return { deps, repos, a: repos.forUser(a.id), b: repos.forUser(b.id), aId: a.id, bId: b.id };
}
