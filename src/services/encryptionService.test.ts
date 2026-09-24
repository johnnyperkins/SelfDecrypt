import { beforeEach, describe, expect, it, vi } from 'vitest'
import { decryptBytes, encryptBytes } from './encryptionService'

describe('encryption service', () => {
  // Failures log their cause by design; the expected ones would bury real
  // output under stack traces.
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  it('round-trips bytes through encrypt and decrypt', async () => {
    const content = 'plain text oh no!'
    const bytes = new TextEncoder().encode(content)
    const password = 'theywillneverguessthis'

    const encrypted = await encryptBytes(bytes, password)
    expect(encrypted.success).toBe(true)
    if (!encrypted.success) {
      return
    }
    expect(encrypted.value).toBeInstanceOf(Uint8Array)

    const decrypted = await decryptBytes(encrypted.value, password)
    expect(decrypted.success).toBe(true)
    if (!decrypted.success) {
      return
    }
    expect(new TextDecoder().decode(decrypted.value)).toEqual(content)
  })

  it('returns a failure result instead of throwing on invalid input', async () => {
    const result = await encryptBytes(
      // @ts-expect-error testing invalid data to cause failure
      null,
      'whoCares?',
    )

    expect(result.success).toBe(false)
  })

  it('returns a failure result on a wrong password', async () => {
    const bytes = new TextEncoder().encode('wow')

    const encrypted = await encryptBytes(bytes, 'guess_me')
    expect(encrypted.success).toBe(true)
    if (!encrypted.success) {
      return
    }

    const decrypted = await decryptBytes(encrypted.value, 'is-it-this')
    expect(decrypted.success).toBe(false)
  })

  it('returns a failure result on invalid ciphertext', async () => {
    const invalidCiphertext = new Uint8Array([1, 2, 3])

    const result = await decryptBytes(invalidCiphertext, 'blah')
    expect(result.success).toBe(false)
  })
})
