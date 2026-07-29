import {
  PAYLOAD_ID,
  type Payload,
  type PayloadReadResult,
  parsePayloadJson,
  serializePayloadScript,
} from './utils/payload'

export type CapturedPageState = {
  snapshot: string
  payloadResult: PayloadReadResult
}

// Every element the build emits carries this attribute (see the
// snapshot-markers plugin in vite.config.js). It is what lets a clone tell its
// own markup apart from anything a browser extension injected before capture.
export const SNAPSHOT_MARKER = 'data-sd'

// Serializes the current document into a self-standing HTML string and reads
// any embedded payload. The payload element is removed BEFORE serializing so
// the snapshot is always payload-free; a fresh payload is inserted at encrypt
// time and clones chain infinitely without accumulating stale blocks.
export const capturePageState = (doc: Document): CapturedPageState => {
  const payloadEl = doc.getElementById(PAYLOAD_ID)
  const payloadResult: PayloadReadResult = payloadEl
    ? parsePayloadJson(payloadEl.textContent ?? '')
    : { kind: 'none' }

  payloadEl?.remove()

  const doctype = doc.doctype
    ? `<!DOCTYPE ${doc.doctype.name}>`
    : '<!DOCTYPE html>'

  return {
    snapshot: `${doctype}\n${doc.documentElement.outerHTML}`,
    payloadResult,
  }
}

// Browser extensions (dark-mode themes, wallet providers, coupon injectors)
// mutate the DOM before DOMContentLoaded, so the captured snapshot can carry
// their nodes - third-party script that would ship inside every generated
// vault, and a leak of which extensions the sender runs. The build stamps
// every app-owned element with SNAPSHOT_MARKER; anything unmarked at the top
// level is foreign and dropped here, at clone-build time. #app is emptied
// outright: it is empty at capture time by construction, so any content is
// injected - and a raw-text element smuggled in there could carry a literal
// '</body>' that would derail insertPayloadIntoSnapshot.
//
// This runs when a clone is built, not when the page loads: a marker
// regression then surfaces as an inline error on the encrypt form instead of
// bricking every existing vault at open.
//
// Known limit: attributes an extension stamps onto marked elements survive;
// only whole foreign nodes and the structural elements' attributes are
// covered.
export const sanitizeSnapshot = (snapshot: string): string => {
  const doc = new DOMParser().parseFromString(snapshot, 'text/html')
  const root = doc.documentElement
  if (!root.querySelector(`[${SNAPSHOT_MARKER}]`)) {
    // No legitimate caller holds an unmarked snapshot: artifacts are stamped
    // at build time and the dev page clones via /__self.html instead of its
    // own DOM. Passing one through would ship unsanitized clones on a total
    // marker regression - the exact failure this function exists to stop.
    throw new Error('Snapshot carries no data-sd markers')
  }

  const head = doc.head
  const body = doc.body

  for (const parent of [head, body]) {
    for (const node of Array.from(parent.childNodes)) {
      // Comments and non-blank text are foreign too - extensions drop marker
      // comments that would otherwise ship in every clone. Blank text stays
      // so the serialization keeps its formatting.
      const keep =
        node.nodeType === Node.ELEMENT_NODE
          ? (node as Element).hasAttribute(SNAPSHOT_MARKER)
          : node.nodeType === Node.TEXT_NODE && !node.textContent?.trim()
      if (!keep) {
        node.remove()
      }
    }
  }

  // Extensions also tag the structural elements themselves (attributes,
  // classes); nothing app-owned lives there beyond the language.
  for (const el of [root, head, body]) {
    for (const attr of Array.from(el.attributes)) {
      if (attr.name !== 'lang' && attr.name !== SNAPSHOT_MARKER) {
        el.removeAttribute(attr.name)
      }
    }
  }

  doc.getElementById('app')?.replaceChildren()

  // A clone without its bundle is a dead file that still looks like a vault.
  if (!root.querySelector(`script[type="module"][${SNAPSHOT_MARKER}]`)) {
    throw new Error('Snapshot sanitization removed the application script')
  }

  const doctype = doc.doctype
    ? `<!DOCTYPE ${doc.doctype.name}>`
    : '<!DOCTYPE html>'
  return `${doctype}\n${root.outerHTML}`
}

// The counterpart of capturePageState's payload stripping: turns a payload-free
// snapshot into a clone carrying the given payload.
export const insertPayloadIntoSnapshot = (
  snapshot: string,
  payload: Payload,
): string => {
  const i = snapshot.lastIndexOf('</body>')
  if (i === -1) {
    throw new Error('Snapshot missing </body>')
  }
  return `${snapshot.slice(0, i)}${serializePayloadScript(payload)}\n${snapshot.slice(i)}`
}
