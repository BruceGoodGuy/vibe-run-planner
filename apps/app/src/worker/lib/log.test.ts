import { describe, expect, it } from 'vitest';
import { REDACTED, createLogger, redact } from './log';

const TOKEN = 'ghp_FAKE0123456789abcdefTOKEN';

describe('redact', () => {
  it('che giá trị có tên khoá nhạy cảm, ở mọi tầng và trong mảng', () => {
    const input = {
      accessToken: TOKEN,
      nested: { Authorization: `Bearer ${TOKEN}`, list: [{ api_key: TOKEN }, { cookie: TOKEN }] },
      refresh_token: TOKEN,
      clientSecret: TOKEN,
      password: TOKEN,
      sessionId: TOKEN,
      privateKey: TOKEN,
      keep: 'ok',
      count: 3,
    };
    const out = redact(input);
    expect(JSON.stringify(out)).not.toContain(TOKEN);
    expect(out).toMatchObject({ keep: 'ok', count: 3, accessToken: REDACTED });
  });

  it('không sửa đối tượng gốc', () => {
    const input = { token: TOKEN };
    redact(input);
    expect(input.token).toBe(TOKEN);
  });

  it('Error chỉ còn tên, không còn message (có thể chứa dữ liệu)', () => {
    expect(redact({ e: new TypeError(TOKEN) })).toEqual({ e: { name: 'TypeError' } });
  });

  it('dừng ở độ sâu 5 và bỏ hàm', () => {
    const deep = { a: { b: { c: { d: { e: { f: TOKEN } } } } }, fn: () => TOKEN };
    const text = JSON.stringify(redact(deep));
    expect(text).not.toContain(TOKEN);
    expect(text).toContain('[quá sâu]');
  });
});

describe('createLogger', () => {
  it('ghi một dòng JSON có level, event, requestId và đã che token', () => {
    const lines: string[] = [];
    const log = createLogger('req-1', (line) => lines.push(line));
    log.warn('login_failed', { token: TOKEN, method: 'POST' });
    expect(lines).toHaveLength(1);
    expect(lines[0]).not.toContain(TOKEN);
    expect(JSON.parse(lines[0] ?? '')).toEqual({
      level: 'warn',
      event: 'login_failed',
      requestId: 'req-1',
      token: REDACTED,
      method: 'POST',
    });
  });

  it('trường của caller không ghi đè được level, event, requestId', () => {
    const lines: string[] = [];
    createLogger('req-2', (line) => lines.push(line)).info('x', {
      requestId: 'gia',
      level: 'error',
    });
    expect(JSON.parse(lines[0] ?? '')).toMatchObject({ requestId: 'req-2', level: 'info' });
  });
});
