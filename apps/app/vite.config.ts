import { cloudflare } from '@cloudflare/vite-plugin';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { serviceWorker } from './build/service-worker';
import { stripDevVars } from './build/strip-dev-vars';

export default defineConfig(({ isPreview }) => ({
  plugins: [
    react(),
    tailwindcss(),
    serviceWorker(),
    // `vite preview` dùng thư mục state cục bộ riêng: e2e chạy dev và preview cùng lúc, chung một
    // thư mục thì SQLite của binding mô phỏng (rate limiter…) bị khoá (SQLITE_BUSY).
    cloudflare({ persistState: isPreview ? { path: '.wrangler/state-preview' } : true }),
    // Sau `cloudflare`: xoá bản chép biến local mà plugin trên ghi vào bundle Worker (T49).
    stripDevVars(),
  ],
  // Cổng cố định cho khớp baseURL trong playwright.config.ts.
  server: { port: 5173, strictPort: true },
}));
