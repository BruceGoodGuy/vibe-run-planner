import { ApiErrorSchema, HealthResponseSchema } from '@run-planner/contracts';
import { exports } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { version } from '../../../../package.json';

const call = (path: string) => exports.default.fetch(`https://run-planner.test${path}`);

describe('GET /api/health', () => {
  it('trả 200 với { ok: true, version } đúng schema', async () => {
    const res = await call('/api/health');
    expect(res.status).toBe(200);
    const body = HealthResponseSchema.parse(await res.json());
    expect(body).toEqual({ ok: true, version });
  });

  it('không cho cache', async () => {
    const res = await call('/api/health');
    expect(res.headers.get('Cache-Control')).toBe('no-store');
  });

  it('chỉ nhận GET', async () => {
    const res = await exports.default.fetch('https://run-planner.test/api/health', {
      method: 'POST',
    });
    expect(res.status).toBe(404);
  });
});

describe('route không tồn tại', () => {
  it('trả 404 dạng { error: { code, message } }', async () => {
    const res = await call('/api/khong-co');
    expect(res.status).toBe(404);
    const body = ApiErrorSchema.parse(await res.json());
    expect(body.error.code).toBe('not_found');
  });
});
