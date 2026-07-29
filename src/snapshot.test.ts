// @vitest-environment happy-dom

import { describe, expect, it } from 'vitest'
import {
  capturePageState,
  insertPayloadIntoSnapshot,
  sanitizeSnapshot,
} from './snapshot'
import {
  PAYLOAD_ID,
  type Payload,
  serializePayloadScript,
} from './utils/payload'

const parseDoc = (html: string): Document =>
  new DOMParser().parseFromString(html, 'text/html')

describe('capturePageState', () => {
  it('reports no payload when none is embedded', () => {
    const doc = parseDoc('<!DOCTYPE html><html><body><h1>Hi</h1></body></html>')
    const { snapshot, payloadResult } = capturePageState(doc)
    expect(payloadResult).toEqual({ kind: 'none' })
    expect(snapshot).toContain('<!DOCTYPE html>')
    expect(snapshot).toContain('<h1>Hi</h1>')
  })

  it('reads a present payload and strips it from the snapshot', () => {
    const payload: Payload = { version: 2, ciphertext: 'AAAA' }
    const doc = parseDoc(
      `<!DOCTYPE html><html><body><h1>Hi</h1>${serializePayloadScript(
        payload,
      )}</body></html>`,
    )
    const { snapshot, payloadResult } = capturePageState(doc)
    expect(payloadResult).toEqual({ kind: 'present', payload })
    expect(snapshot).not.toContain('id="payload"')
  })

  it('reports corrupt for malformed embedded payload JSON', () => {
    const doc = parseDoc(
      '<!DOCTYPE html><html><body><script type="application/json" id="payload">{bad</script></body></html>',
    )
    const { payloadResult } = capturePageState(doc)
    expect(payloadResult).toEqual({ kind: 'corrupt' })
  })

  it('produces a snapshot that round-trips through insert + re-parse', () => {
    // A ciphertext containing '</script>' exercises the '<' escaping that
    // keeps the payload block from terminating the script element early.
    const payload: Payload = {
      version: 2,
      ciphertext: '</script><img src=x>',
    }
    const doc = parseDoc(
      '<!DOCTYPE html><html><body><h1>App</h1></body></html>',
    )
    const { snapshot } = capturePageState(doc)
    const cloned = insertPayloadIntoSnapshot(snapshot, payload)

    const clonedDoc = parseDoc(cloned)
    const { payloadResult } = capturePageState(clonedDoc)
    expect(payloadResult).toEqual({ kind: 'present', payload })
  })
})

describe('sanitizeSnapshot', () => {
  // The shape a built artifact has: every app-owned element stamped by the
  // snapshot-markers plugin in vite.config.js.
  const markedPage = (extra: {
    head?: string
    body?: string
    htmlAttrs?: string
  }) => `<!DOCTYPE html>
<html data-sd lang="en"${extra.htmlAttrs ?? ''}><head data-sd><meta data-sd charset="UTF-8"><title data-sd>Self Decrypt</title><script data-sd type="module">app()</script>${extra.head ?? ''}</head><body data-sd><div data-sd id="app"></div>${extra.body ?? ''}</body></html>`

  it('drops unmarked head and body nodes but keeps marked ones', () => {
    const clean = sanitizeSnapshot(
      markedPage({
        head: '<style class="darkreader">html{}</style>',
        body: '<div id="evil-banner">injected</div>',
      }),
    )

    expect(clean).not.toContain('darkreader')
    expect(clean).not.toContain('evil-banner')
    expect(clean).toMatch(/<title[^>]*>Self Decrypt<\/title>/)
    expect(clean).toContain('app()')
    expect(clean).toContain('id="app"')
  })

  it('strips extension attributes from the html element', () => {
    const clean = sanitizeSnapshot(
      markedPage({ htmlAttrs: ' data-darkreader-mode="dynamic"' }),
    )

    expect(clean).not.toContain('data-darkreader-mode')
    expect(clean).toContain('lang="en"')
  })

  it('empties #app so injected raw-text content cannot carry a stray </body>', () => {
    const injected = markedPage({}).replace(
      '<div data-sd id="app"></div>',
      // A <style> is a raw-text element: its content serializes unescaped,
      // so this smuggled '</body>' would fool insertPayloadIntoSnapshot.
      '<div data-sd id="app"><style>x{} /* </body> */</style></div>',
    )

    const clean = sanitizeSnapshot(injected)

    expect(clean).toMatch(/<div[^>]*id="app"><\/div>/)
    expect(clean.indexOf('</body>')).toBe(clean.lastIndexOf('</body>'))
  })

  it('fails loudly when sanitization would produce a clone without its script', () => {
    // Markers present but none on the module script: a build regression that
    // must surface as an encrypt-time error, not as a dead file at the
    // recipient.
    const broken =
      '<!DOCTYPE html><html data-sd><head data-sd><script type="module">app()</script></head><body data-sd></body></html>'

    expect(() => sanitizeSnapshot(broken)).toThrow(/application script/i)
  })

  it('drops foreign comment and text nodes at the top level', () => {
    const clean = sanitizeSnapshot(
      markedPage({
        head: '<!-- DarkReader v4.9 injected -->',
        body: '<!-- evil-ext-comment -->grammarly-loaded',
      }),
    )

    expect(clean).not.toContain('DarkReader')
    expect(clean).not.toContain('evil-ext-comment')
    expect(clean).not.toContain('grammarly-loaded')
  })

  it('throws on a snapshot with no markers at all', () => {
    // A total marker regression must fail the encrypt loudly, not quietly
    // ship unsanitized clones.
    const unmarked =
      '<!DOCTYPE html><html><head><script type="module">app()</script></head><body></body></html>'

    expect(() => sanitizeSnapshot(unmarked)).toThrow(/no data-sd markers/i)
  })

  it('round-trips a sanitized snapshot through insert + capture', () => {
    const payload: Payload = { version: 2, ciphertext: 'AAAA' }
    const clean = sanitizeSnapshot(
      markedPage({ body: '<div id="evil-banner">x</div>' }),
    )
    const clone = insertPayloadIntoSnapshot(clean, payload)

    const { payloadResult } = capturePageState(parseDoc(clone))
    expect(payloadResult).toEqual({ kind: 'present', payload })
  })
})

describe('insertPayloadIntoSnapshot', () => {
  const payload: Payload = { version: 2, ciphertext: 'AAAA' }

  it('inserts the payload block immediately before </body>', () => {
    const snapshot = '<!DOCTYPE html>\n<html><body><h1>Hi</h1></body></html>'
    const out = insertPayloadIntoSnapshot(snapshot, payload)
    expect(out).toContain(`id="${PAYLOAD_ID}"`)
    expect(out.indexOf(`id="${PAYLOAD_ID}"`)).toBeLessThan(
      out.indexOf('</body>'),
    )
    expect(out.indexOf('</body>')).toBeGreaterThan(-1)
  })

  it('inserts before the LAST </body> when several appear', () => {
    const snapshot = '<html><body>text </body> more<body>tail</body></html>'
    const out = insertPayloadIntoSnapshot(snapshot, payload)
    const scriptIndex = out.indexOf(`id="${PAYLOAD_ID}"`)
    expect(scriptIndex).toBeGreaterThan(out.indexOf('tail'))
  })

  it('throws when there is no </body>', () => {
    expect(() => insertPayloadIntoSnapshot('<html></html>', payload)).toThrow(
      /missing <\/body>/i,
    )
  })
})
