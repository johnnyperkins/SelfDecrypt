// Uint8Array.prototype.toBase64 / Uint8Array.fromBase64 are recent additions,
// so they are declared here rather than coming from `lib`. Where they exist
// they do the whole conversion in one native call; the fallbacks below build a
// JS string the size of the input first, which for a large vault is a second
// copy of it in memory and the one place a big file would fail as a stack
// overflow rather than a clean error.
declare global {
  interface Uint8Array {
    toBase64?(): string
  }
  interface Uint8ArrayConstructor {
    fromBase64?(base64: string): Uint8Array
  }
}

export const uint8ArrayToBase64 = (bytes: Uint8Array): string => {
  if (typeof bytes.toBase64 === 'function') {
    return bytes.toBase64()
  }

  // Chunked because String.fromCharCode takes its input as arguments, and a
  // whole vault's worth at once would blow the argument limit.
  const chunkSize = 0x8000
  let binary = ''
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize)
    binary += String.fromCharCode.apply(null, chunk as unknown as number[])
  }
  return btoa(binary)
}

// Base64 encodes 3 bytes per 4 characters, so 3/4 of the string length
// approximates the decoded byte count (ignoring padding).
export const approximateBase64Bytes = (base64: string): number =>
  Math.floor(base64.length * 0.75)

export const base64ToUint8Array = (base64: string): Uint8Array => {
  if (typeof Uint8Array.fromBase64 === 'function') {
    return Uint8Array.fromBase64(base64)
  }

  const binaryString = atob(base64)
  const len = binaryString.length
  const bytes = new Uint8Array(len)
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i)
  }
  return bytes
}
