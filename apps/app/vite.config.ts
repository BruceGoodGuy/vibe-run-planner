import { cloudflare } from '@cloudflare/vite-plugin';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { serviceWorker } from './build/service-worker';

export default defineConfig(({ isPreview }) => ({
  plugins: [
    react(),
    tailwindcss(),
    serviceWorker(),
    // `vite preview` dùng thư mục state cục bộ riêng: e2e chạy dev và preview cùng lúc, chung một
    // thư mục thì SQLite của binding mô phỏng (rate limiter…) bị khoá (SQLITE_BUSY).
    cloudflare({ persistState: isPreview ? { path: '.wrangler/state-preview' } : true }),
  ],
  // Cổng cố định cho khớp baseURL trong playwright.config.ts.
  server: { port: 5173, strictPort: true },
}));
