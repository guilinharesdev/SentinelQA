import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const api = new URL(env.SENTINEL_API_URL ?? 'http://127.0.0.1:3001');
  if (!['http:', 'https:'].includes(api.protocol) || api.href !== api.origin + '/') {
    throw new Error('SENTINEL_API_URL must be the origin of the Sentinel API');
  }
  const proxy = { '/api/v1': { target: api.origin, changeOrigin: true } };
  return {
    plugins: [react(), tailwindcss()],
    server: { host: '127.0.0.1', port: 3000, strictPort: true, proxy },
    preview: { host: '127.0.0.1', port: 3000, strictPort: true, proxy },
  };
});
