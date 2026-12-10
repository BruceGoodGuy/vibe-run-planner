import { Ipv4Schema, Ipv6Schema } from '@run-planner/contracts';

/*
 * Khoá hạn mức mã khôi phục theo IP (schema bản 2). Không lưu IP: chỉ HMAC-SHA256 của IP đã chuẩn
 * hoá, với khoá riêng `IP_HASH_KEY`. Quy tắc app: IPv6 gộp theo /64, vì một thiết bị thường có
 * cả mạng /64 và đổi địa chỉ trong đó tuỳ ý (RFC 8981); IPv4 tính từng địa chỉ.
 */

const IPV4 = Ipv4Schema;
const IPV6 = Ipv6Schema;

/** Mở rộng IPv6 thành 8 nhóm hex (không có số 0 đứng đầu). `null` nếu sai. */
function ipv6Groups(ip: string): string[] | null {
  const [head = '', tail, ...rest] = ip.toLowerCase().split('::');
  if (rest.length > 0) return null;
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const missing = 8 - left.length - right.length;
  if (tail === undefined ? missing !== 0 : missing < 1) return null;
  const groups = [...left, ...Array<string>(tail === undefined ? 0 : missing).fill('0'), ...right];
  return groups.map((g) => Number.parseInt(g, 16).toString(16));
}

/** IP dùng làm khoá hạn mức: IPv4 nguyên địa chỉ, IPv6 thành tiền tố /64. Không hợp lệ thì `null`. */
export function normalizeIp(ip: string): string | null {
  if (IPV4.safeParse(ip).success) return ip;
  if (!IPV6.safeParse(ip).success) return null;
  const mapped = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
  if (mapped?.[1] && IPV4.safeParse(mapped[1]).success) return mapped[1];
  const groups = ipv6Groups(ip);
  return groups ? `${groups.slice(0, 4).join(':')}::/64` : null;
}

/** HMAC-SHA256 hex của IP đã chuẩn hoá. */
export async function recoveryIpKey(normalizedIp: string, hashKey: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(hashKey),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(normalizedIp)));
  return Array.from(mac, (b) => b.toString(16).padStart(2, '0')).join('');
}
