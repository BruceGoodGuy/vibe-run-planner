// Chỉ dùng trong test: authenticator WebAuthn bằng phần mềm (khoá ES256 qua WebCrypto, attestation
// `none`). Đi hết đường thật của thư viện xác minh trong runtime Workers, không giả chữ ký.
import type { AuthenticationResponse, RegistrationResponse } from '@run-planner/contracts';

const enc = new TextEncoder();

function b64url(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function concat(...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let i = 0;
  for (const p of parts) {
    out.set(p, i);
    i += p.length;
  }
  return out;
}

const u32 = (n: number) =>
  new Uint8Array([(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]);

// CBOR tối thiểu (RFC 8949) đủ cho COSE key và attestationObject.
type Cbor = number | string | Uint8Array | Map<Cbor, Cbor>;
function cborHead(major: number, n: number): Uint8Array {
  if (n < 24) return new Uint8Array([(major << 5) | n]);
  if (n < 256) return new Uint8Array([(major << 5) | 24, n]);
  return new Uint8Array([(major << 5) | 25, n >> 8, n & 255]);
}
function cbor(v: Cbor): Uint8Array {
  if (typeof v === 'number') return v >= 0 ? cborHead(0, v) : cborHead(1, -1 - v);
  if (typeof v === 'string') {
    const b = enc.encode(v);
    return concat(cborHead(3, b.length), b);
  }
  if (v instanceof Uint8Array) return concat(cborHead(2, v.length), v);
  const parts: Uint8Array[] = [cborHead(5, v.size)];
  for (const [k, val] of v) parts.push(cbor(k), cbor(val));
  return concat(...parts);
}

/** Chữ ký ECDSA của WebCrypto là r‖s (64 byte); WebAuthn cần dạng DER. */
function rawToDer(raw: Uint8Array): Uint8Array {
  const int = (b: Uint8Array) => {
    let i = 0;
    while (i < b.length - 1 && b[i] === 0) i++;
    let v = b.slice(i);
    if ((v[0] ?? 0) & 0x80) v = concat(new Uint8Array([0]), v);
    return concat(new Uint8Array([0x02, v.length]), v);
  };
  const body = concat(int(raw.slice(0, 32)), int(raw.slice(32)));
  return concat(new Uint8Array([0x30, body.length]), body);
}

const sha256 = async (b: Uint8Array) =>
  new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(b)));

interface Options {
  challenge: string;
  rp?: { id?: string };
  rpId?: string;
  user?: { id: string };
}

export interface SoftAuthenticatorOptions {
  /** Bỏ cờ UV (xác minh người dùng) để kiểm server buộc Face ID. */
  readonly userVerified?: boolean;
}

/** Một authenticator giữ đúng một passkey (như Face ID trên một máy). */
export async function softAuthenticator(origin: string, opts: SoftAuthenticatorOptions = {}) {
  const keys = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
    'sign',
    'verify',
  ])) as CryptoKeyPair;
  const credentialId = crypto.getRandomValues(new Uint8Array(16));
  let signCount = 0;
  let userHandle: string | undefined;
  const flags = 0x01 | (opts.userVerified === false ? 0 : 0x04); // UP | UV

  async function coseKey() {
    const pub = new Uint8Array(
      (await crypto.subtle.exportKey('raw', keys.publicKey)) as ArrayBuffer,
    );
    return cbor(
      new Map<Cbor, Cbor>([
        [1, 2],
        [3, -7],
        [-1, 1],
        [-2, pub.slice(1, 33)],
        [-3, pub.slice(33, 65)],
      ]),
    );
  }

  const clientData = (type: string, challenge: string, o = origin) =>
    enc.encode(JSON.stringify({ type, challenge, origin: o, crossOrigin: false }));

  return {
    credentialId: b64url(credentialId),
    /** Cho bộ đếm lùi lại (giả lập khoá bị sao chép). */
    setSignCount(n: number) {
      signCount = n;
    },

    /**
     * Khoá của passkey này cho e2e (T07): khoá công khai COSE (base64url) để gắn vào người dùng
     * test, khoá bí mật PKCS#8 (base64) để nạp vào passkey ảo của Chromium (CDP).
     */
    async exportForTest() {
      const pkcs8 = new Uint8Array(
        (await crypto.subtle.exportKey('pkcs8', keys.privateKey)) as ArrayBuffer,
      );
      let bin = '';
      for (const b of pkcs8) bin += String.fromCharCode(b);
      return {
        credentialId: b64url(credentialId),
        publicKey: b64url(await coseKey()),
        privateKeyPkcs8: btoa(bin),
      };
    },

    async create(raw: Record<string, unknown>, o = origin): Promise<RegistrationResponse> {
      const options = raw as unknown as Options;
      userHandle = options.user?.id;
      const rpId = options.rp?.id ?? new URL(origin).hostname;
      const cose = await coseKey();
      const authData = concat(
        await sha256(enc.encode(rpId)),
        new Uint8Array([flags | 0x40]), // AT: có dữ liệu credential
        u32(signCount),
        new Uint8Array(16), // AAGUID rỗng (attestation none)
        new Uint8Array([0, credentialId.length]),
        credentialId,
        cose,
      );
      const attestationObject = cbor(
        new Map<Cbor, Cbor>([
          ['fmt', 'none'],
          ['attStmt', new Map()],
          ['authData', authData],
        ]),
      );
      return {
        id: b64url(credentialId),
        rawId: b64url(credentialId),
        type: 'public-key',
        response: {
          clientDataJSON: b64url(clientData('webauthn.create', options.challenge, o)),
          attestationObject: b64url(attestationObject),
          transports: ['internal'],
        },
        authenticatorAttachment: 'platform',
        clientExtensionResults: {},
      };
    },

    async get(raw: Record<string, unknown>, o = origin): Promise<AuthenticationResponse> {
      const options = raw as unknown as Options;
      signCount += 1;
      const rpId = options.rpId ?? new URL(origin).hostname;
      const authData = concat(
        await sha256(enc.encode(rpId)),
        new Uint8Array([flags]),
        u32(signCount),
      );
      const cd = clientData('webauthn.get', options.challenge, o);
      const signed = concat(authData, await sha256(cd));
      const sig = new Uint8Array(
        await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, keys.privateKey, signed),
      );
      return {
        id: b64url(credentialId),
        rawId: b64url(credentialId),
        type: 'public-key',
        response: {
          clientDataJSON: b64url(cd),
          authenticatorData: b64url(authData),
          signature: b64url(rawToDer(sig)),
          ...(userHandle ? { userHandle } : {}),
        },
        authenticatorAttachment: 'platform',
        clientExtensionResults: {},
      };
    },
  };
}
