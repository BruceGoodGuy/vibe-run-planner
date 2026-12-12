import { UiProvider } from '@run-planner/ui';
import { StrictMode, type ComponentType } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { syncThemeWithStorage } from './lib/theme';
import './styles.css';

const root = document.getElementById('root');
if (!root) throw new Error('Thiếu phần tử #root trong index.html');
const container = root;
syncThemeWithStorage();

// Một số trình duyệt có thể thu hồi cache khi ứng dụng ít được mở.
if (import.meta.env.PROD) void navigator.storage?.persist?.().catch(() => undefined);

async function pickRoot(): Promise<ComponentType> {
  // Trang soát component chỉ có khi dev: Vite thay import.meta.env.DEV bằng false khi build,
  // nên nhánh này và chunk của nó bị loại (scripts/assert-no-dev-ui.cjs kiểm lại bản build).
  if (import.meta.env.DEV && window.location.pathname === '/dev/ui') {
    const { UiGallery } = await import('./dev/UiGallery');
    return UiGallery;
  }
  return App;
}

void pickRoot().then((Root) => {
  createRoot(container).render(
    <StrictMode>
      <UiProvider>
        <Root />
      </UiProvider>
    </StrictMode>,
  );
});
