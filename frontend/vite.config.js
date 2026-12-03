import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import os from 'node:os'
import path from 'node:path'

const disposableBuildDir = path.join(os.tmpdir(), 'pineneedledesigns-frontend-dist')
const backendOrigin = `http://127.0.0.1:${Number(process.env.PORT) || 3001}`

const liveReadProxy = {
  target: 'https://pineneedledesigns.store',
  changeOrigin: true,
  proxyTimeout: 15000,
  bypass(req, res) {
    if (req.method === 'GET' || req.method === 'HEAD') return
    res.writeHead(405, { Allow: 'GET, HEAD' })
    res.end()
    return req.url
  },
  configure(proxy) {
    proxy.on('proxyReq', (request) => {
      for (const header of ['cookie', 'authorization', 'x-csrf-token', 'referer', 'origin']) {
        request.removeHeader(header)
      }
    })
    proxy.on('proxyRes', (response) => {
      delete response.headers['set-cookie']
    })
  },
}

const liveStorefrontRoutes = {
  '^/api/storefront/(?:catalog|collections/[^/?]+(?:/(?:subcollections|products))?)(?:\\?|$)': liveReadProxy,
  '^/api/dev-live/store-settings(?:\\?|$)': {
    ...liveReadProxy,
    rewrite: (url) => url.replace('/api/dev-live/store-settings', '/api/settings'),
  },
  ...(process.env.PINE_LIVE_SUCCESS_STORIES === 'true'
    ? { '^/api/success-stories(?:/|\\?|$)': liveReadProxy }
    : {}),
  '^/uploads/': liveReadProxy,
}

export default defineConfig({
  plugins: [vue()],
  base: '/',
  server: {
    host: '127.0.0.1',
    port: Number(process.env.VITE_PORT || 5203),
    strictPort: true,
    proxy: {
      ...(process.env.VITE_LIVE_STOREFRONT === 'true' ? liveStorefrontRoutes : {}),
      '/api': {
        target: backendOrigin,
        changeOrigin: true,
      },
      '/uploads': {
        target: backendOrigin,
        changeOrigin: true,
      },
    },
  },
  build: {
    // Verification builds are disposable and must stay outside the Dropbox-backed
    // repository. Release builds explicitly copy this completed output into docs.
    outDir: process.env.PINE_BUILD_OUT_DIR || disposableBuildDir,
    emptyOutDir: true,
    rollupOptions: {
      output: {
        entryFileNames: 'assets/index-[hash].js',
        chunkFileNames: 'assets/[name]-[hash].js',
      },
    },
  },
})
