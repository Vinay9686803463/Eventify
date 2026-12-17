import react from '@vitejs/plugin-react'
import process from 'node:process'
import { defineConfig, loadEnv } from 'vite'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  const api = new URL(env.VITE_API_BASE_URL || env.VITE_API_URL || 'http://127.0.0.1:8000/api/v1')
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(api.hostname)
  if ((api.protocol !== 'https:' && !(local && api.protocol === 'http:')) ||
      api.username || api.password || api.search || api.hash || api.pathname !== '/api/v1' ||
      (process.env.VERCEL && local)) {
    throw new Error('Set VITE_API_BASE_URL to the HTTPS API origin followed by /api/v1')
  }
  return {
    // Keep even small font subsets on the same origin under font-src 'self'.
    build: { assetsInlineLimit: file => file.endsWith('.woff2') ? false : undefined },
    plugins: [react(), {
      name: 'eventify-connect-policy',
      apply: 'build',
      transformIndexHtml() {
        return [{
          tag: 'meta',
          attrs: { 'http-equiv': 'Content-Security-Policy', content: `connect-src 'self' ${api.origin}` },
          injectTo: 'head-prepend',
        }]
      },
    }],
  }
})
