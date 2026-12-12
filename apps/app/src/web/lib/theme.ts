export type Theme = 'system' | 'light' | 'dark';

const STORAGE_KEY = 'rp-theme';
const CHANGE_EVENT = 'rp-theme-change';

function normalizeTheme(value: string | null | undefined): Theme {
  return value === 'light' || value === 'dark' ? value : 'system';
}

export function readTheme(): Theme {
  try {
    return normalizeTheme(window.localStorage.getItem(STORAGE_KEY));
  } catch {
    return 'system';
  }
}

export function getTheme(): Theme {
  return normalizeTheme(document.documentElement.dataset.theme);
}

function applyTheme(theme: Theme): void {
  const root = document.documentElement;
  if (theme === 'system') root.removeAttribute('data-theme');
  else root.dataset.theme = theme;

  const metas = document.querySelectorAll<HTMLMetaElement>(
    'meta[name="theme-color"][data-system-color]',
  );
  const forcedColor = document.querySelector<HTMLMetaElement>(
    `meta[name="theme-color"][media="(prefers-color-scheme: ${theme})"]`,
  )?.dataset.systemColor;
  for (const meta of metas) {
    meta.content = forcedColor ?? meta.getAttribute('data-system-color')!;
  }

  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function setTheme(theme: Theme): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    // Vẫn áp dụng lựa chọn cho tab hiện tại khi trình duyệt chặn ghi.
  }
  applyTheme(theme);
}

export function subscribeToTheme(onChange: () => void): () => void {
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => window.removeEventListener(CHANGE_EVENT, onChange);
}

export function syncThemeWithStorage(): () => void {
  applyTheme(readTheme());
  const onStorage = (event: StorageEvent) => {
    if (event.key !== STORAGE_KEY && event.key !== null) return;
    try {
      if (event.storageArea !== window.localStorage) return;
    } catch {
      return;
    }
    applyTheme(readTheme());
  };
  window.addEventListener('storage', onStorage);
  return () => window.removeEventListener('storage', onStorage);
}
