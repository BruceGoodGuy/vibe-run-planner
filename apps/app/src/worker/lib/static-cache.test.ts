import { describe, expect, it } from 'vitest';
import { staticCacheControl } from './static-cache';

describe('staticCacheControl', () => {
  it.each([
    ['/assets/app-abc.js', 200, 'text/javascript', 'public, max-age=31536000, immutable'],
    ['/assets/app-abc.css', 206, 'text/css', 'public, max-age=31536000, immutable'],
    ['/fonts/font.woff2', 200, 'font/woff2', 'public, max-age=2592000'],
    ['/pwa/icon.png', 200, 'image/png', 'public, max-age=2592000'],
    ['/assets/thieu.js', 200, 'TEXT/HTML; charset=utf-8', 'no-cache'],
    ['/fonts/thieu.woff2', 200, 'text/html', 'no-cache'],
    ['/pwa/thieu.png', 200, 'text/html', 'no-cache'],
    ['/', 200, 'text/html', 'no-cache'],
    ['/plan/abc', 200, 'text/html', 'no-cache'],
    ['/sw.js', 200, 'text/javascript', 'no-cache'],
    ['/manifest.webmanifest', 200, 'application/manifest+json', 'no-cache'],
    ['/robots.txt', 200, 'text/plain', 'no-cache'],
    ['/favicon.ico', 200, 'image/x-icon', 'no-cache'],
    ['/assets/app.js', 301, null, 'no-cache'],
    ['/assets/thieu.js', 404, 'text/plain', 'no-cache'],
    ['/fonts/font.woff2', 500, 'text/plain', 'no-cache'],
    ['/assets/app.js', 304, null, null],
    ['/sw.js', 304, 'text/javascript', null],
    ['/api/assets/app.js', 200, 'application/json', null],
    ['/api', 200, 'application/json', null],
  ])('%s (%i, %s) → %s', (pathname, status, contentType, expected) => {
    expect(staticCacheControl(pathname, status, contentType)).toBe(expected);
  });
});
