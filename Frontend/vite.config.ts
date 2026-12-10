import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  return {
    plugins: [react()],
    server: {
      host: 'localhost',
      port: 5173,
      strictPort: true,
      proxy: {
        '/api': {
          target: env.BACKEND_PROXY_TARGET || 'https://localhost:7101',
          changeOrigin: true,
          // Only for the ASP.NET development certificate on localhost.
          secure: false,
          timeout: 360_000,
          proxyTimeout: 360_000,
        },
      },
    },
  }
})
