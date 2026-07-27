import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { base64ToUint8Array, uint8ArrayToBase64 } from './encoding'

// Whether the native Uint8Array base64 methods exist depends on the runtime,
// so neither path is reliably covered by just running the suite. These stub
// them in and out so both are exercised wherever the tests run.
//
// The stub has to match the spec, not merely work: an over-strict fake would
// let the tests certify rejection behavior the real method does not have.
// Both real paths skip ASCII whitespace and reject a trailing chunk of one
// character, so the stub does too.
const BASE64_WHITESPACE = /[\t\n\f\r ]/g

const stubToBase64 = function (this: Uint8Array): string {
  return Buffer.from(this).toString('base64')
}

const stubFromBase64 = (base64: string): Uint8Array => {
  const stripped = base64.replace(BASE64_WHITESPACE, '')
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(stripped) || stripped.length % 4 === 1) {
    throw new SyntaxError('invalid base64')
  }
  return new Uint8Array(Buffer.from(stripped, 'base64'))
}

const setNativeBase64 = (present: boolean): void => {
  if (present) {
    Uint8Array.prototype.toBase64 = stubToBase64
    Uint8Array.fromBase64 = stubFromBase64
  } else {
    Reflect.deleteProperty(Uint8Array.prototype, 'toBase64')
    Reflect.deleteProperty(Uint8Array, 'fromBase64')
  }
}

const originalToBase64 = Uint8Array.prototype.toBase64
const originalFromBase64 = Uint8Array.fromBase64

afterEach(() => {
  if (originalToBase64) {
    Uint8Array.prototype.toBase64 = originalToBase64
  } else {
    Reflect.deleteProperty(Uint8Array.prototype, 'toBase64')
  }
  if (originalFromBase64) {
    Uint8Array.fromBase64 = originalFromBase64
  } else {
    Reflect.deleteProperty(Uint8Array, 'fromBase64')
  }
})

describe.each([true, false])('base64 (native: %s)', (native) => {
  beforeEach(() => {
    setNativeBase64(native)
  })

  it('round-trips arbitrary bytes', () => {
    const bytes = new Uint8Array(1024)
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = (i * 7) % 256
    }

    expect(base64ToUint8Array(uint8ArrayToBase64(bytes))).toEqual(bytes)
  })

  it('agrees on a known vector', () => {
    const bytes = new TextEncoder().encode('Hello World!')

    expect(uint8ArrayToBase64(bytes)).toBe('SGVsbG8gV29ybGQh')
    expect(base64ToUint8Array('SGVsbG8gV29ybGQh')).toEqual(bytes)
  })

  it('handles empty input', () => {
    expect(uint8ArrayToBase64(new Uint8Array(0))).toBe('')
    expect(base64ToUint8Array('')).toEqual(new Uint8Array(0))
  })

  it('encodes bytes that need padding', () => {
    expect(uint8ArrayToBase64(new TextEncoder().encode('a + / ?'))).toBe(
      'YSArIC8gPw==',
    )
  })

  it('respects the view bounds of a subarray', () => {
    const view = new Uint8Array([0, 1, 2, 3, 4, 5]).subarray(2, 4)

    expect(base64ToUint8Array(uint8ArrayToBase64(view))).toEqual(
      new Uint8Array([2, 3]),
    )
  })

  it('handles data larger than the fallback chunk size', () => {
    const bytes = new Uint8Array(0x8000 * 2 + 5)
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = i % 256
    }

    expect(base64ToUint8Array(uint8ArrayToBase64(bytes))).toEqual(bytes)
  })

  it('round-trips unicode content', () => {
    const original = '•øØø¥øØø•'
    const bytes = new TextEncoder().encode(original)

    expect(
      new TextDecoder().decode(base64ToUint8Array(uint8ArrayToBase64(bytes))),
    ).toBe(original)
  })

  it('throws on malformed base64', () => {
    // The decrypt handler funnels this into the same error path as a wrong
    // password, so both implementations have to throw rather than return junk.
    expect(() => base64ToUint8Array('!!!not base64!!!')).toThrow()
    // A trailing chunk of one character cannot decode to any whole byte.
    expect(() => base64ToUint8Array('SGVsbG8gV29ybGQhA')).toThrow()
  })

  it('tolerates whitespace, which both implementations skip', () => {
    expect(base64ToUint8Array('SGVs bG8=')).toEqual(
      new TextEncoder().encode('Hello'),
    )
    expect(base64ToUint8Array('SGVs\nbG8=')).toEqual(
      new TextEncoder().encode('Hello'),
    )
  })
})
