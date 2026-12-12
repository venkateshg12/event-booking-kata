import { fileURLToPath } from 'node:url';

import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');

  // The browser only ever calls /api on its own origin, so there is no CORS
  // and no withCredentials (DECISIONS §4). Vite forwards /api to the API here;
  // Vercel does the same in production.
  const proxy = {
    '/api': { target: env.VITE_API_PROXY_TARGET ?? 'http://localhost:4000', changeOrigin: true },
  };

  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
    },
    server: { proxy },
    preview: { proxy },
  };
});
