// @vitest-environment happy-dom

import { describe, expect, it } from 'vitest'
import {
  type ContainerEntry,
  decodeContainer,
  encodeContainer,
} from './container'

const textEntry = (name: string, text: string): ContainerEntry => ({
  type: 'text',
  name,
  data: new TextEncoder().encode(text),
})

const fileEntry = (name: string, data: Uint8Array): ContainerEntry => ({
  type: 'file',
  name,
  data,
})

describe('encodeContainer / decodeContainer', () => {
  it('round-trips a text-only container', () => {
    const entries = [textEntry('note.txt', 'hello there')]
    expect(decodeContainer(encodeContainer(entries))).toEqual(entries)
  })

  it('round-trips a files-only container', () => {
    const entries = [
      fileEntry('a.bin', new Uint8Array([1, 2, 3])),
      fileEntry('b.bin', new Uint8Array([4, 5, 6, 7])),
    ]
    expect(decodeContainer(encodeContainer(entries))).toEqual(entries)
  })

  it('round-trips a mixed container of text and files', () => {
    const entries = [
      textEntry('note.txt', 'remember the milk'),
      fileEntry('photo.jpg', new Uint8Array([0xde, 0xad, 0xbe, 0xef])),
      fileEntry('doc.pdf', new Uint8Array([9, 8, 7])),
    ]
    expect(decodeContainer(encodeContainer(entries))).toEqual(entries)
  })

  it('round-trips unicode entry names', () => {
    const entries = [
      fileEntry('ノート 📝.txt', new Uint8Array([1])),
      textEntry('mémo façade ¿qué?.md', 'çontent'),
      fileEntry('中文文件名.dat', new Uint8Array([2])),
    ]
    expect(decodeContainer(encodeContainer(entries))).toEqual(entries)
  })

  it('round-trips an entry with empty data', () => {
    const entries = [textEntry('empty.txt', '')]
    const decoded = decodeContainer(encodeContainer(entries))
    expect(decoded).toEqual(entries)
    expect(decoded[0].data.length).toBe(0)
  })

  it('round-trips binary data including 0x00 and 0xff bytes', () => {
    const data = new Uint8Array(256)
    for (let i = 0; i < 256; i++) {
      data[i] = i
    }
    data[0] = 0x00
    data[255] = 0xff
    const entries = [fileEntry('all-bytes.bin', data)]
    const decoded = decodeContainer(encodeContainer(entries))
    expect(decoded).toEqual(entries)
    expect(decoded[0].data[0]).toBe(0x00)
    expect(decoded[0].data[255]).toBe(0xff)
  })

  it('preserves entry order across many entries', () => {
    const entries = Array.from({ length: 10 }, (_, i) =>
      fileEntry(`file-${i}.bin`, new Uint8Array([i, i + 1])),
    )
    const decoded = decodeContainer(encodeContainer(entries))
    expect(decoded.map((entry) => entry.name)).toEqual(
      entries.map((entry) => entry.name),
    )
    expect(decoded).toEqual(entries)
  })

  it('rejects encoding an empty entry list', () => {
    expect(() => encodeContainer([])).toThrow(/at least one entry/)
  })

  it('rejects truncated input', () => {
    const bytes = encodeContainer([textEntry('note.txt', 'hello')])
    expect(() => decodeContainer(bytes.subarray(0, bytes.length - 1))).toThrow(
      /truncated/,
    )
    expect(() => decodeContainer(bytes.subarray(0, 8))).toThrow(/truncated/)
    expect(() => decodeContainer(new Uint8Array(0))).toThrow(/truncated/)
    expect(() => decodeContainer(new Uint8Array([1, 5]))).toThrow(/truncated/)
  })

  it('rejects an unknown version byte', () => {
    const bytes = encodeContainer([textEntry('note.txt', 'hello')])
    const wrongVersion = bytes.slice()
    wrongVersion[0] = 2
    expect(() => decodeContainer(wrongVersion)).toThrow(
      /Unsupported container version: 2/,
    )
    wrongVersion[0] = 0
    expect(() => decodeContainer(wrongVersion)).toThrow(
      /Unsupported container version: 0/,
    )
  })

  it('rejects a container declaring zero entries', () => {
    const bytes = new Uint8Array([1, 0, 0, 0, 0])
    expect(() => decodeContainer(bytes)).toThrow(/no entries/)
  })

  it('rejects trailing bytes after the last entry', () => {
    const valid = encodeContainer([textEntry('note.txt', 'hello')])
    const padded = new Uint8Array(valid.length + 3)
    padded.set(valid)
    expect(() => decodeContainer(padded)).toThrow(/trailing/)
  })

  it('rejects an unknown entry type byte', () => {
    const bytes = encodeContainer([textEntry('note.txt', 'hello')]).slice()
    bytes[5] = 7 // first entry type byte follows the 5-byte header
    expect(() => decodeContainer(bytes)).toThrow(/Unknown entry type: 7/)
  })
})
