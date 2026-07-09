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
