/// <reference types="node" />
// Dùng project UI (jsdom) của Vitest; project Worker chỉ quét test .ts.
import { readFileSync } from 'node:fs';
import { URL as FileURL } from 'node:url';
import { runInNewContext } from 'node:vm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getTheme, readTheme, setTheme, subscribeToTheme, syncThemeWithStorage } from './theme';

const html = readFileSync(new FileURL('../../../index.html', import.meta.url), 'utf8');
const initScript = readFileSync(
  new FileURL('../../../public/theme-init.js', import.meta.url),
  'utf8',
);
const tokens = readFileSync(
  new FileURL('../../../../../packages/ui/src/styles/tokens.css', import.meta.url),
  'utf8',
);
const canvas = /--color-canvas: light-dark\((#[\da-f]{6}), (#[\da-f]{6})\);/i
  .exec(tokens)!
  .slice(1)
  .map((color) => color.toUpperCase());
const META = 'meta[name="theme-color"]';

function snapshotTheme() {
  return {
    theme: document.documentElement.getAttribute('data-theme'),
    colors: Array.from(document.querySelectorAll<HTMLMetaElement>(META), (meta) => meta.content),
  };
}

beforeEach(() => {
  document.head.replaceChildren(
    ...new DOMParser().parseFromString(html, 'text/html').querySelectorAll(META),
  );
  document.documentElement.removeAttribute('data-theme');
  localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
  document.head.querySelectorAll(META).forEach((meta) => meta.remove());
  document.documentElement.removeAttribute('data-theme');
});

describe('giao diện', () => {
  it.each([
    [null, 'system'],
    ['system', 'system'],
    ['tối', 'system'],
    ['DARK', 'system'],
    ['light', 'light'],
    ['dark', 'dark'],
  ] as const)('theme-init.js và theme.ts đọc %s từ cùng khoá và áp dụng %s', (stored, theme) => {
    if (stored !== null) localStorage.setItem('rp-theme', stored);
    expect(readTheme()).toBe(theme);
    runInNewContext(initScript, { document, window });
    const initial = snapshotTheme();
    const colors =
      theme === 'system' ? canvas : Array<string>(2).fill(canvas[theme === 'light' ? 0 : 1]!);
    expect(initial).toEqual({ theme: theme === 'system' ? null : theme, colors });

    setTheme(theme === 'dark' ? 'light' : 'dark');
    expect(localStorage.getItem('rp-theme')).toBe(theme === 'dark' ? 'light' : 'dark');
    if (stored === null) localStorage.removeItem('rp-theme');
    else localStorage.setItem('rp-theme', stored);
    const stop = syncThemeWithStorage();
    try {
      expect(snapshotTheme()).toEqual(initial);
      expect(getTheme()).toBe(theme);
    } finally {
      stop();
    }
  });

  it('dùng màu hệ thống khi không đọc được localStorage', () => {
    document.documentElement.dataset.theme = 'dark';
    vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
      throw new DOMException('Trình duyệt chặn lưu trữ', 'SecurityError');
    });
    expect(readTheme()).toBe('system');
    runInNewContext(initScript, { document, window });
    expect(snapshotTheme()).toEqual({ theme: null, colors: canvas });

    setTheme('dark');
    expect(getTheme()).toBe('dark');
    const stop = syncThemeWithStorage();
    try {
      expect(snapshotTheme()).toEqual({ theme: null, colors: canvas });
    } finally {
      stop();
    }
  });

  it('đồng bộ sự kiện localStorage giữa các tab, kể cả khi xoá toàn bộ', () => {
    const stop = syncThemeWithStorage();
    const listener = vi.fn();
    const unsubscribe = subscribeToTheme(listener);
    try {
      sessionStorage.setItem('rp-theme', 'light');
      window.dispatchEvent(
        new StorageEvent('storage', { key: 'rp-theme', storageArea: sessionStorage }),
      );
      expect(listener).not.toHaveBeenCalled();

      localStorage.setItem('rp-theme', 'dark');
      window.dispatchEvent(
        new StorageEvent('storage', { key: 'rp-theme', storageArea: localStorage }),
      );
      expect(getTheme()).toBe('dark');

      localStorage.clear();
      window.dispatchEvent(new StorageEvent('storage', { storageArea: localStorage }));
      expect(getTheme()).toBe('system');
      expect(listener).toHaveBeenCalledTimes(2);
    } finally {
      unsubscribe();
      stop();
      sessionStorage.clear();
    }
  });
});
