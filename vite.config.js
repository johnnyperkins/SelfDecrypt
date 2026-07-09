import { build } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

// Dev-only middleware exposing `/__self.html`: a production single-file build
// of this app produced in-process. `npm run dev` serves un-inlined `<script
// src>` tags, so the live page cannot clone itself; getSelfHtml() falls back to
// this endpoint to obtain a fully self-contained copy. Never part of the prod
// bundle (apply: 'serve').
function selfHtmlDevPlugin() {
  /** @type {Promise<string> | null} */
  let cache = null

  const buildSelfHtml = async (root) => {
    // configFile: false keeps this build from re-loading vite.config.js (which
    // would re-add selfHtmlDevPlugin and recurse). write: false leaves dist/
    // untouched and returns the HTML in memory.
    //
    // The dev server sets process.env.NODE_ENV=development, which this
    // in-process build inherits over any `mode` option, leaving
    // import.meta.env.DEV true in the clone. The clone must behave like a
    // production file (use its inlined snapshot, never fetch /__self.html),
    // so force NODE_ENV for the duration of the build.
    const prevNodeEnv = process.env.NODE_ENV
    process.env.NODE_ENV = 'production'
    let result
    try {
      result = await build({
        root,
        configFile: false,
        mode: 'production',
        logLevel: 'silent',
        plugins: [viteSingleFile()],
        build: {
          write: false,
          rollupOptions: { input: 'index.html' },
        },
      })
    } finally {
      process.env.NODE_ENV = prevNodeEnv
    }

    const outputs = Array.isArray(result) ? result[0].output : result.output
    const htmlAsset = outputs.find(
      (chunk) => chunk.type === 'asset' && chunk.fileName.endsWith('.html'),
    )
    if (!htmlAsset) {
      throw new Error('Self build produced no HTML asset')
    }
    return htmlAsset.source
  }

  return {
    name: 'self-html-dev',
    apply: 'serve',
    configureServer(server) {
      const root = server.config.root

      // Any watcher event invalidates: the build is lazy and deduped by the
      // cached promise, so rebuilding too eagerly is cheap and a stale clone
      // is not. No path filtering that could silently go stale.
      const invalidate = () => {
        cache = null
      }
      server.watcher.on('change', invalidate)
      server.watcher.on('add', invalidate)
      server.watcher.on('unlink', invalidate)

      server.middlewares.use('/__self.html', async (_req, res) => {
        try {
          if (cache === null) {
            cache = buildSelfHtml(root)
            cache.catch(() => {
              cache = null // let the next request retry after a failed build
            })
          }
          const html = await cache
          res.setHeader('Content-Type', 'text/html')
          res.end(html)
        } catch (error) {
          console.error(error)
          res.statusCode = 500
          res.end('Failed to build self HTML')
        }
      })
    },
  }
}

export default {
  plugins: [viteSingleFile(), selfHtmlDevPlugin()],
  test: {
    include: ['src/**/*.test.ts'],
  },
  build: {
    outDir: 'dist',
    rollupOptions: {
      input: 'index.html',
    },
  },
}
