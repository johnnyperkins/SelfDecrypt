import { build } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

// A generated vault is a file people email around and open from disk, and the
// README promises it makes zero network requests. Without a policy that is an
// emergent property of the current code; with one it is a rule anybody can
// verify by opening the file in a text editor.
//
// 'unsafe-inline' is unavoidable in a single-file build, so this does not stop
// an injected script from running - what it stops is that script reaching the
// network. Hashing the inlined bundle instead would be stronger, but the app
// re-serializes its own HTML to clone itself, and a hash that survives that
// round trip in one browser and not another fails closed: a dead file.
//
// The tag is applied at build time only. Dev serves external scripts and needs
// connect-src for /__self.html and the HMR socket.
const CSP = [
  "default-src 'none'",
  "script-src 'unsafe-inline'",
  "style-src 'unsafe-inline'",
  'img-src data:', // the favicon is a data: URI
  "form-action 'none'",
  "base-uri 'none'",
].join('; ')

function cspPlugin() {
  return {
    name: 'inline-csp',
    apply: 'build',
    // A tag descriptor rather than a string replace on '<head>': Vite and
    // viteSingleFile are free to change that formatting, and String.replace
    // fails silently on a miss - which would ship an artifact with no policy.
    transformIndexHtml: () => ({
      tags: [
        {
          tag: 'meta',
          attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP },
          injectTo: 'head-prepend',
        },
      ],
    }),
  }
}

// Every plugin that shapes the artifact. The dev server's in-process clone
// build runs with `configFile: false`, so it cannot inherit the list below -
// it must reference this one. A plugin added to only one of the two would
// silently make dev-generated clones differ from `vite build` output.
const artifactPlugins = () => [viteSingleFile(), cspPlugin()]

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
        plugins: artifactPlugins(),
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
  plugins: [...artifactPlugins(), selfHtmlDevPlugin()],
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
