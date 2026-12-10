import { describe, expect, it } from 'vitest';
import { normalizeIp, recoveryIpKey } from './recovery-ip';

describe('chuẩn hoá IP cho hạn mức mã khôi phục', () => {
  it('IPv4 giữ nguyên; IPv4 nhúng trong IPv6 thành IPv4', () => {
    expect(normalizeIp('203.0.113.7')).toBe('203.0.113.7');
    expect(normalizeIp('::ffff:203.0.113.7')).toBe('203.0.113.7');
  });

  it('IPv6 gộp theo /64: cùng mạng con chung một khoá', () => {
    expect(normalizeIp('2001:db8:1:2:aaaa::1')).toBe('2001:db8:1:2::/64');
    expect(normalizeIp('2001:DB8:1:2:ffff:ffff:ffff:ffff')).toBe('2001:db8:1:2::/64');
    expect(normalizeIp('2001:db8::1')).toBe('2001:db8:0:0::/64');
    expect(normalizeIp('::1')).toBe('0:0:0:0::/64');
  });

  it('không phải IP thì null', () => {
    expect(normalizeIp('')).toBeNull();
    expect(normalizeIp('localhost')).toBeNull();
    expect(normalizeIp('999.1.1.1')).toBeNull();
    expect(normalizeIp('1.2.3.4, 5.6.7.8')).toBeNull();
  });
});

describe('khoá HMAC của IP', () => {
  const KEY = 'khoa-test-0123456789abcdef0123456789abcdef'; // gitleaks:allow (giá trị test)

  it('tất định, 64 ký tự hex, không chứa IP; khác khoá thì khác', async () => {
    const a = await recoveryIpKey('203.0.113.7', KEY);
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(await recoveryIpKey('203.0.113.7', KEY)).toBe(a);
    expect(await recoveryIpKey('203.0.113.8', KEY)).not.toBe(a);
    expect(await recoveryIpKey('203.0.113.7', `${KEY}x`)).not.toBe(a);
  });
});
