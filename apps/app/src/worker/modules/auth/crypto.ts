/** Mã hoá base64url không đệm (RFC 4648 §5). */
export function base64url(bytes: Uint8Array): string {
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function sha256(text: string): Promise<ArrayBuffer> {
  return crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
}

/** SHA-256 hex: cách lưu ID phiên trong D1 (SECURITY §1, không lưu ID thô). */
export async function sha256Hex(text: string): Promise<string> {
  const digest = new Uint8Array(await sha256(text));
  return Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * So hai chuỗi bí mật trong thời gian hằng: băm cả hai (cùng độ dài 32 byte) rồi so bằng
 * `crypto.subtle.timingSafeEqual` của Workers, nên không lộ độ dài hay vị trí ký tự sai đầu tiên.
 */
export async function secretEquals(given: string, expected: string): Promise<boolean> {
  const [a, b] = await Promise.all([sha256(given), sha256(expected)]);
  return crypto.subtle.timingSafeEqual(a, b);
}
