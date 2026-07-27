export const PAYLOAD_ID = 'payload'
export const PAYLOAD_VERSION = 2

export type Payload = {
  version: typeof PAYLOAD_VERSION
  ciphertext: string
}

export const makePayload = (ciphertext: string): Payload => ({
  version: PAYLOAD_VERSION,
  ciphertext,
})

export const serializePayloadScript = (payload: Payload): string =>
  `<script type="application/json" id="${PAYLOAD_ID}">${JSON.stringify(
    payload,
  ).replaceAll('<', '\\u003c')}</${'script'}>`

export type PayloadReadResult =
  | { kind: 'none' }
  | { kind: 'present'; payload: Payload }
  // A payload this copy of the tool is too old to read. Kept distinct from
  // 'corrupt' because the two call for opposite reactions: corrupt means the
  // data is gone, unsupported means the data is fine and the reader is stale.
  | { kind: 'unsupported'; version: number }
  | { kind: 'corrupt' }

export const parsePayloadJson = (raw: string): PayloadReadResult => {
  try {
    const parsed = JSON.parse(raw)
    if (typeof parsed === 'object' && parsed !== null) {
      const { version, ciphertext } = parsed as Record<string, unknown>
      if (typeof version === 'number' && version > PAYLOAD_VERSION) {
        return { kind: 'unsupported', version }
      }
      if (version === PAYLOAD_VERSION && typeof ciphertext === 'string') {
        return {
          kind: 'present',
          payload: { version: PAYLOAD_VERSION, ciphertext },
        }
      }
    }
  } catch {
    // Fall through: unparseable and unrecognised are the same to the caller.
  }
  return { kind: 'corrupt' }
}
