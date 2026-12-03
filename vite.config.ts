import { defineConfig } from 'vite'

export default defineConfig({
  base: './',
  optimizeDeps: {
    include: ['three', 'three/addons/utils/BufferGeometryUtils.js']
  },
  build: {
    rollupOptions: {
      input: 'night-lilies.html',
      output: { manualChunks: { three: ['three'] } }
    }
  },
  plugins: [{
    name: 'bouquet-homepage',
    enforce: 'post',
    configureServer(server) {
      server.middlewares.use((req, _res, next) => {
        if (req.url?.split('?')[0] === '/') req.url = '/night-lilies.html' + req.url.slice(1)
        next()
      })
    },
    generateBundle(_options, bundle) {
      const entry = bundle['night-lilies.html']
      if (entry?.type === 'asset') this.emitFile({ type: 'asset', fileName: 'index.html', source: entry.source })
    }
  }]
})
