import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const sparkUrl = env.VITE_SPARK_PROXY_TARGET || 'http://localhost:8000';
  const sparkOrigin = new URL(sparkUrl).origin;
  const base = env.VITE_BASE_PATH || '/';

  return {
    base,
    plugins: [react()],
    server: {
      port: 5173,
      proxy: {
        '/api': {
          target: sparkUrl,
          changeOrigin: true,
          headers: {
            Origin: sparkOrigin,
          },
          rewrite: (path) => path.replace(/^\/api/, ''),
          cookiePathRewrite: {
            '/admin': '/api/admin',
            '/': '/api',
          },
        },
      },
    },
  };
});
