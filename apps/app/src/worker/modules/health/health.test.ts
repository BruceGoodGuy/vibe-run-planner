import { HealthResponseSchema } from '@run-planner/contracts';
import { exports } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { version } from '../../../../package.json';

// Gọi Worker thật trong workerd với binding thật từ wrangler.jsonc (rate limit, ASSETS).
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

  it('có header bảo mật', async () => {
    const res = await call('/api/health');
    expect(res.headers.get('Content-Security-Policy')).toContain("default-src 'self'");
    expect(res.headers.get('X-Request-Id')).toBeTruthy();
  });

  it('chỉ GET là công khai: POST cùng Origin cần phiên (401)', async () => {
    const res = await exports.default.fetch('https://run-planner.test/api/health', {
      method: 'POST',
      headers: { Origin: 'https://run-planner.test' },
    });
    expect(res.status).toBe(401);
  });
});
