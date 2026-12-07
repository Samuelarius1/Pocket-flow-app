import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { handleAssistant } from '../api/assistant-handler'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '')
  return {
  root: 'web',
  plugins: [react(), {
    name: 'pocketflow-assistant-api',
    configureServer(server) {
      server.middlewares.use('/api/assistant', async (req, res) => {
        let body = ''
        for await (const chunk of req) body += String(chunk)
        const headers = new Headers()
        if (req.headers.authorization) headers.set('authorization', String(req.headers.authorization))
        if (req.headers['content-type']) headers.set('content-type', String(req.headers['content-type']))
        const request = new Request('http://localhost/api/assistant', {
          method: req.method || 'POST',
          headers,
          body: req.method === 'GET' || req.method === 'HEAD' ? undefined : body,
        })
        const response = await handleAssistant(request, env)
        res.statusCode = response.status
        response.headers.forEach((value, name) => res.setHeader(name, value))
        res.end(await response.text())
      })
    },
  }],
  define: {
    'import.meta.env.VITE_SUPABASE_URL': JSON.stringify(env.NEXT_PUBLIC_SUPABASE_URL || env.SUPABASE_URL),
    'import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY': JSON.stringify(env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || env.SUPABASE_PUBLISHABLE_KEY),
    'import.meta.env.VITE_SUPABASE_REDIRECT_URL': JSON.stringify(env.NEXT_PUBLIC_DEV_SUPABASE_REDIRECT_URL),
  },
  server: {
    host: '0.0.0.0',
    proxy: {
      '/api': env.VITE_API_PROXY_TARGET || 'http://127.0.0.1:8080',
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  }
  }
})
