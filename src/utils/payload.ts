export type Payload = { filename: string; ciphertext: string }

export const PAYLOAD_ID = 'payload'

export const serializePayloadScript = (payload: Payload): string =>
  `<script type="application/json" id="${PAYLOAD_ID}">${JSON.stringify(
    payload,
  ).replaceAll('<', '\\u003c')}</${'script'}>`

export type PayloadReadResult =
  | { kind: 'none' }
  | { kind: 'present'; payload: Payload }
  | { kind: 'corrupt' }

export const parsePayloadJson = (raw: string): PayloadReadResult => {
  try {
    const parsed = JSON.parse(raw)
    if (
      typeof parsed === 'object' &&
      parsed !== null &&
      typeof parsed.filename === 'string' &&
      typeof parsed.ciphertext === 'string'
    ) {
      return {
        kind: 'present',
        payload: { filename: parsed.filename, ciphertext: parsed.ciphertext },
      }
    }
    return { kind: 'corrupt' }
  } catch {
    return { kind: 'corrupt' }
  }
}
