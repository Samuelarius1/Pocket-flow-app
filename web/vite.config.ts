import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ mode }) => ({
  root: 'web',
  envDir: 'web',
  plugins: [react()],
  server: {
    host: '0.0.0.0',
    proxy: {
      '/api': loadEnv(mode, 'web', 'VITE_').VITE_API_PROXY_TARGET || 'http://127.0.0.1:8080',
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
}))
