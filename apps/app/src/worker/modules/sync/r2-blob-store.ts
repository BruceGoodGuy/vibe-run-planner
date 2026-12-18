import type { BlobStore } from './ports';

/**
 * Kho file FIT gốc trên R2 (T69, bucket `fit-storage`, binding `FIT_BUCKET`). File chứa toàn bộ
 * GPS nên không có route nào trả file ra ngoài; chỉ luồng đồng bộ và phân tích đọc.
 * Đã có object cùng khoá thì không ghi đè (`onlyIf` với etag bất kỳ: R2 bỏ qua lệnh ghi).
 */
export function r2BlobStore(bucket: R2Bucket): BlobStore {
  return {
    async putIfAbsent(key, bytes) {
      await bucket.put(key, bytes, {
        onlyIf: { etagDoesNotMatch: '*' },
        httpMetadata: { contentType: 'application/vnd.ant.fit' },
      });
    },
  };
}
