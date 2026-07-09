import { describe, expect, it } from 'vitest'
import { base64ToUint8Array, uint8ArrayToBase64 } from './encoding'

describe('uint8ArrayToBase64', () => {
  it('converts a Uint8Array to a valid base64 string', () => {
    const bytes = new TextEncoder().encode('Hello World!')
    expect(uint8ArrayToBase64(bytes)).toBe('SGVsbG8gV29ybGQh')
  })

  it('handles an empty Uint8Array', () => {
    expect(uint8ArrayToBase64(new Uint8Array(0))).toBe('')
  })

  it('correctly converts special characters', () => {
    const bytes = new TextEncoder().encode('a + / ?')
    expect(uint8ArrayToBase64(bytes)).toBe('YSArIC8gPw==')
  })

  it('respects the view bounds of a subarray', () => {
    const full = new Uint8Array([0, 1, 2, 3, 4, 5])
    const view = full.subarray(2, 4)
    const roundTripped = base64ToUint8Array(uint8ArrayToBase64(view))
    expect(roundTripped).toEqual(new Uint8Array([2, 3]))
  })

  it('handles data larger than the chunk size', () => {
    const bytes = new Uint8Array(0x8000 * 2 + 5)
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = i % 256
    }
    const roundTripped = base64ToUint8Array(uint8ArrayToBase64(bytes))
    expect(roundTripped).toEqual(bytes)
  })
})

describe('base64ToUint8Array', () => {
  it('converts a valid base64 string to a Uint8Array', () => {
    const uint8Array = base64ToUint8Array('SGVsbG8gV29ybGQh')
    expect(uint8Array).toBeInstanceOf(Uint8Array)
    expect(new TextDecoder().decode(uint8Array)).toBe('Hello World!')
  })

  it('handles an empty base64 string', () => {
    const uint8Array = base64ToUint8Array('')
    expect(uint8Array).toBeInstanceOf(Uint8Array)
    expect(uint8Array.length).toBe(0)
  })

  it('round-trips unicode content', () => {
    const originalString = '•øØø¥øØø•'
    const bytes = new TextEncoder().encode(originalString)
    const base64String = uint8ArrayToBase64(bytes)
    const uint8Array = base64ToUint8Array(base64String)
    expect(new TextDecoder().decode(uint8Array)).toBe(originalString)
  })
})
