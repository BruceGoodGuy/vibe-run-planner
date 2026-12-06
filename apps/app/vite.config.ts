import { cloudflare } from '@cloudflare/vite-plugin';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), cloudflare()],
  // Cổng cố định cho khớp baseURL trong playwright.config.ts.
  server: { port: 5173, strictPort: true },
});
