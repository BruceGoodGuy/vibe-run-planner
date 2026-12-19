/**
 * Chữ ký VAPID (RFC 8292) cho Web Push (T30): JWT ES256 ký bằng Web Crypto, không dùng thư viện.
 * Push không kèm nội dung nên không cần mã hoá aes128gcm (RFC 8291).
 */
export interface VapidKeys {
  /** Khoá công khai P-256 dạng điểm không nén (65 byte), base64url. */
  readonly publicKey: string;
  /** Khoá bí mật P-256 (32 byte), base64url. */
  readonly privateKey: string;
}

/** Liên hệ của bên gửi theo RFC 8292 §2.1. Dịch vụ push dùng khi cần báo lỗi. */
export const VAPID_SUBJECT = 'https://github.com/BruceGoodGuy/vibe-run-planner';
/** Hạn của JWT. RFC 8292 cho tối đa 24 giờ; Apple từ chối JWT quá một giờ. */
const JWT_TTL_S = 60 * 60;

export function base64UrlEncode(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/u, '');
}

export function base64UrlDecode(value: string): Uint8Array {
  const binary = atob(value.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

const text = (value: unknown) => base64UrlEncode(new TextEncoder().encode(JSON.stringify(value)));

/** Nhập khoá bí mật; sai định dạng (không phải điểm P-256 hợp lệ) thì trả `null`. */
export async function importVapidKey(keys: VapidKeys): Promise<CryptoKey | null> {
  try {
    const point = base64UrlDecode(keys.publicKey);
    if (point.length !== 65 || point[0] !== 4) return null;
    return await crypto.subtle.importKey(
      'jwk',
      {
        kty: 'EC',
        crv: 'P-256',
        d: keys.privateKey,
        x: base64UrlEncode(point.slice(1, 33)),
        y: base64UrlEncode(point.slice(33, 65)),
        ext: false,
      },
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['sign'],
    );
  } catch {
    return null;
  }
}

/** Header `Authorization` cho một endpoint. `aud` là origin của dịch vụ push. */
export async function vapidAuthorization(
  endpoint: string,
  publicKey: string,
  key: CryptoKey,
  nowMs: number,
): Promise<string> {
  const header = text({ typ: 'JWT', alg: 'ES256' });
  const claims = text({
    aud: new URL(endpoint).origin,
    exp: Math.floor(nowMs / 1000) + JWT_TTL_S,
    sub: VAPID_SUBJECT,
  });
  const unsigned = `${header}.${claims}`;
  // Web Crypto trả chữ ký ECDSA dạng r||s (64 byte), đúng định dạng JWS cần.
  const signature = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    key,
    new TextEncoder().encode(unsigned),
  );
  return `vapid t=${unsigned}.${base64UrlEncode(new Uint8Array(signature))}, k=${publicKey}`;
}
