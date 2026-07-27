export type ContainerEntry = {
  type: 'text' | 'file'
  name: string
  data: Uint8Array
}

const CONTAINER_VERSION = 1

const TYPE_TEXT = 0
const TYPE_FILE = 1

// Binary layout (all u32 values little-endian):
//   [u8 version = 1]
//   [u32 entryCount]
//   per entry:
//     [u8 type: 0=text, 1=file]
//     [u32 nameLen][name utf8]
//     [u32 dataLen][data bytes]

// Lengths go into the container as u32. setUint32 wraps silently past this,
// which would encode a vault that decodes to different bytes than it held -
// worse than refusing, since the failure only surfaces on the recipient's end.
const MAX_U32 = 0xffffffff

export const encodeContainer = (entries: ContainerEntry[]): Uint8Array => {
  if (entries.length === 0) {
    throw new Error('Container must have at least one entry')
  }

  const encoder = new TextEncoder()
  const encoded = entries.map((entry) => ({
    type: entry.type === 'text' ? TYPE_TEXT : TYPE_FILE,
    name: encoder.encode(entry.name),
    data: entry.data,
  }))

  let totalLength = 1 + 4
  for (const entry of encoded) {
    if (entry.name.length > MAX_U32 || entry.data.length > MAX_U32) {
      throw new Error('Container entry is too large to encode')
    }
    totalLength += 1 + 4 + entry.name.length + 4 + entry.data.length
  }

  const bytes = new Uint8Array(totalLength)
  const view = new DataView(bytes.buffer)
  let offset = 0

  view.setUint8(offset, CONTAINER_VERSION)
  offset += 1
  view.setUint32(offset, encoded.length, true)
  offset += 4

  for (const entry of encoded) {
    view.setUint8(offset, entry.type)
    offset += 1
    view.setUint32(offset, entry.name.length, true)
    offset += 4
    bytes.set(entry.name, offset)
    offset += entry.name.length
    view.setUint32(offset, entry.data.length, true)
    offset += 4
    bytes.set(entry.data, offset)
    offset += entry.data.length
  }

  return bytes
}

export const decodeContainer = (bytes: Uint8Array): ContainerEntry[] => {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const decoder = new TextDecoder()
  let offset = 0

  const require = (count: number) => {
    if (offset + count > bytes.length) {
      throw new Error('Container data is truncated')
    }
  }

  require(1)
  const version = view.getUint8(offset)
  offset += 1
  if (version !== CONTAINER_VERSION) {
    throw new Error(`Unsupported container version: ${version}`)
  }

  require(4)
  const entryCount = view.getUint32(offset, true)
  offset += 4
  if (entryCount === 0) {
    throw new Error('Container has no entries')
  }

  const entries: ContainerEntry[] = []
  for (let i = 0; i < entryCount; i++) {
    require(1)
    const typeByte = view.getUint8(offset)
    offset += 1
    if (typeByte !== TYPE_TEXT && typeByte !== TYPE_FILE) {
      throw new Error(`Unknown entry type: ${typeByte}`)
    }

    require(4)
    const nameLen = view.getUint32(offset, true)
    offset += 4
    require(nameLen)
    const name = decoder.decode(bytes.subarray(offset, offset + nameLen))
    offset += nameLen

    require(4)
    const dataLen = view.getUint32(offset, true)
    offset += 4
    require(dataLen)
    const data = bytes.slice(offset, offset + dataLen)
    offset += dataLen

    entries.push({ type: typeByte === TYPE_TEXT ? 'text' : 'file', name, data })
  }

  if (offset !== bytes.length) {
    throw new Error('Container has trailing data')
  }

  return entries
}
