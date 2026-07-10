// @vitest-environment happy-dom

import { describe, expect, it } from 'vitest'
import { capturePageState, insertPayloadIntoSnapshot } from './snapshot'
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
