#!/usr/bin/env node
// Tạo cặp khoá VAPID cho Web Push (T30). Chạy ở máy của Penn: `node scripts/generate-vapid-keys.mjs`.
// Khoá chỉ in ra terminal, không ghi file. Đặt vào Worker:
//   wrangler secret put VAPID_PUBLIC_KEY   (dán giá trị dòng "public")
//   wrangler secret put VAPID_PRIVATE_KEY  (dán giá trị dòng "private")
// Đổi khoá thì mọi máy phải bật lại thông báo.
const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
  'sign',
  'verify',
]);
const raw = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
const jwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
console.log(`public:  ${Buffer.from(raw).toString('base64url')}`);
console.log(`private: ${jwk.d}`);
