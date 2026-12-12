/* global document, window */
// Chạy trước khi tải CSS. theme.test.tsx so khớp với lib/theme.ts.
(() => {
  let theme = 'system';
  try {
    const stored = window.localStorage.getItem('rp-theme');
    if (stored === 'light' || stored === 'dark') theme = stored;
  } catch {
    // localStorage có thể bị trình duyệt chặn.
  }

  const root = document.documentElement;
  if (theme === 'system') root.removeAttribute('data-theme');
  else root.dataset.theme = theme;

  const metas = document.querySelectorAll('meta[name="theme-color"][data-system-color]');
  const forcedColor = document.querySelector(
    `meta[name="theme-color"][media="(prefers-color-scheme: ${theme})"]`,
  )?.dataset.systemColor;
  for (const meta of metas) meta.content = forcedColor ?? meta.dataset.systemColor;
})();
