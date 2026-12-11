import { isApiPath } from './http';

/**
 * Cache HTTP cho response ASSETS. `null` giữ nguyên header: response 304, và `/api/*`
 * (phòng thủ thêm, nhánh API không bao giờ được gắn cache `public`).
 */
export function staticCacheControl(
  pathname: string,
  status: number,
  contentType: string | null,
): string | null {
  if (isApiPath(pathname) || status === 304) return null;
  if (status < 200 || status >= 300) return 'no-cache';

  const mediaType = contentType?.split(';', 1)[0]?.trim().toLowerCase();
  if (mediaType === 'text/html' || pathname === '/sw.js' || pathname === '/manifest.webmanifest') {
    return 'no-cache';
  }
  if (pathname.startsWith('/assets/')) return 'public, max-age=31536000, immutable';
  if (pathname.startsWith('/fonts/') || pathname.startsWith('/pwa/')) {
    return 'public, max-age=2592000';
  }
  return 'no-cache';
}
