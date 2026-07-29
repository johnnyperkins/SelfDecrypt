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

/** @returns {import('vite').Plugin} */
function cspPlugin() {
  return {
    name: 'inline-csp',
    apply: 'build',
    // A tag descriptor rather than a string replace on '<head>': Vite and
    // viteSingleFile are free to change that formatting, and String.replace
    // fails silently on a miss - which would ship an artifact with no policy.
    transformIndexHtml: () => [
      {
        tag: 'meta',
        attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP },
        injectTo: 'head-prepend',
      },
    ],
  }
}

// Stamps every element of the artifact HTML with the data-sd marker that
// sanitizeSnapshot (src/snapshot.ts) uses to tell app-owned markup from
// nodes a browser extension injected before capture - without the stamp,
// extension content would ship inside every generated vault.
//
// This must see the HTML BEFORE viteSingleFile inlines the bundle: hooks here
// run during Vite's own HTML processing, while the inlining happens in the
// post-enforced generateBundle that follows, so at this point the document is
// a handful of asset references with no inline script whose contents a regex
// could mangle. viteSingleFile's replaceScript/replaceCss keep the attributes
// of the tags they inline, which carries the stamp onto the final
// <script>/<style>.
/** @returns {import('vite').Plugin} */
function snapshotMarkerPlugin() {
  return {
    name: 'snapshot-markers',
    apply: 'build',
    transformIndexHtml: {
      // 'post' so the CSP meta (injected by cspPlugin above) is stamped too.
      order: 'post',
      handler: (html) =>
        html.replace(/<([a-zA-Z][a-zA-Z0-9-]*)/g, '<$1 data-sd'),
    },
  }
}

// Everything that shapes the artifact. The dev server's in-process clone build
// runs with `configFile: false`, so it inherits nothing from the export below
// and must reference these instead. Anything added to only one of the two
// would silently make dev-generated clones differ from `vite build` output -
// and the e2e suite exercises the dev ones, so the difference would ship
// untested.
const artifactPlugins = () => [
  viteSingleFile(),
  cspPlugin(),
  snapshotMarkerPlugin(),
]

/** @type {import('vite').BuildOptions} */
const artifactBuild = {
  // The polyfill scans for <link rel="modulepreload"> and fetches them. A
  // single-file build has none, so it never fires - but it is the only
  // `fetch(` in an artifact advertised as making zero network requests, and
  // anyone auditing the file finds it before they find out it is inert.
  modulePreload: { polyfill: false },
  rollupOptions: { input: 'index.html' },
}

// Dev-only middleware exposing `/__self.html`: a production single-file build
// of this app produced in-process. `npm run dev` serves un-inlined `<script
// src>` tags, so the live page cannot clone itself; getSelfHtml() falls back to
// this endpoint to obtain a fully self-contained copy. Never part of the prod
// bundle (apply: 'serve').
/** @returns {import('vite').Plugin} */
function selfHtmlDevPlugin() {
  /** @type {Promise<string> | null} */
  let cache = null

  /** @param {string} root */
  const buildSelfHtml = async (root) => {
    // configFile: false keeps this build from re-loading vite.config.js (which
    // would re-add selfHtmlDevPlugin and recurse).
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
          ...artifactBuild,
          write: false, // leaves dist/ untouched; the HTML comes back in memory
        },
      })
    } finally {
      process.env.NODE_ENV = prevNodeEnv
    }

    // `build()` returns a watcher only when build.watch is set, which it is
    // not here; narrow so the output is reachable without a cast at each use.
    const builds = Array.isArray(result) ? result : [result]
    const output = builds.flatMap((entry) =>
      'output' in entry ? entry.output : [],
    )
    const htmlAsset = output.find(
      /** @returns {chunk is import('rollup').OutputAsset} */
      (chunk) => chunk.type === 'asset' && chunk.fileName.endsWith('.html'),
    )
    if (!htmlAsset || typeof htmlAsset.source !== 'string') {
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
            const pending = buildSelfHtml(root)
            cache = pending
            pending.catch(() => {
              // Let the next request retry after a failed build - but only if
              // this build is still the cached one. A watcher event may have
              // invalidated it and a newer build already taken its place;
              // nulling unconditionally would discard that one too.
              if (cache === pending) {
                cache = null
              }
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
    ...artifactBuild,
    outDir: 'dist',
  },
}
