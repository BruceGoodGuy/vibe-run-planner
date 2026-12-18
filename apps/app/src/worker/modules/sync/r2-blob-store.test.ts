import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { r2BlobStore } from './r2-blob-store';

describe('r2BlobStore (T69)', () => {
  it('ghi file mới, không ghi đè file đã có cùng khoá', async () => {
    const store = r2BlobStore(env.FIT_BUCKET);
    const key = `fit/test-r2/${crypto.randomUUID()}.fit`;
    await store.putIfAbsent(key, new Uint8Array([1, 2, 3]));
    await store.putIfAbsent(key, new Uint8Array([9, 9]));
    const object = await env.FIT_BUCKET.get(key);
    expect(new Uint8Array((await object?.arrayBuffer()) ?? new ArrayBuffer(0))).toEqual(
      new Uint8Array([1, 2, 3]),
    );
  });
});
