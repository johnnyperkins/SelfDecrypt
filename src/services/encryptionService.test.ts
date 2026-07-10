import { describe, expect, it } from 'vitest'
import { EncryptionError, decryptFile, encryptBytes } from './encryptionService'
import type {
  EncryptionResultFailure,
  EncryptionResultSuccess,
} from './encryptionService'

describe('encryption utils', () => {
  describe('encryptBytes & decryptFile', () => {
    it('encrypts and decrypts bytes', async () => {
      const content = 'plain text oh no!'
      const bytes = new TextEncoder().encode(content)
      const password = 'theywillneverguessthis'

      // encrypt
      const encryptedResult = (await encryptBytes(
        bytes,
        password,
      )) as EncryptionResultSuccess
      expect(encryptedResult.success).toBe(true)
      expect(encryptedResult.value).toBeInstanceOf(Uint8Array)

      // decrypt
      const decryptedResult = (await decryptFile(
        encryptedResult.value,
        password,
      )) as EncryptionResultSuccess
      expect(decryptedResult.success).toBe(true)
      expect(decryptedResult.value).toBeInstanceOf(Uint8Array)
      expect(new TextDecoder().decode(decryptedResult.value)).toEqual(content)
    })
  })

  describe('encryptBytes', () => {
    it('returns EncryptionFailed on error', async () => {
      const data = null
      const password = 'whoCares?'
      const result = (await encryptBytes(
        // @ts-expect-error testing invalid data to cause failure
        data,
        password,
      )) as EncryptionResultFailure

      expect(result.success).toBe(false)
      expect(result.error).toBe(EncryptionError.EncryptionFailed)
    })
  })

  describe('decryptFile', () => {
    it('returns a DecryptionFailed error result if decryption fails due to incorrect password', async () => {
      const bytes = new TextEncoder().encode('wow')
      const password = 'guess_me'
      const wrongPassword = 'is-it-this'

      // encrypt
      const encryptResult = (await encryptBytes(
        bytes,
        password,
      )) as EncryptionResultSuccess
      expect(encryptResult.success).toBe(true)

      // attempt decrypt
      const ciphertext = encryptResult.value
      const decryptResult = (await decryptFile(
        ciphertext,
        wrongPassword,
      )) as EncryptionResultFailure

      expect(decryptResult.success).toBe(false)
      expect(decryptResult.error).toBe(EncryptionError.DecryptionFailed)
    })

    it('returns a DecryptionFailed error result if decryption fails for invalid ciphertext', async () => {
      const invalidCiphertext = new Uint8Array([1, 2, 3]) // invalid age-encrypted data
      const password = 'blah'

      const decryptResult = (await decryptFile(
        invalidCiphertext,
        password,
      )) as EncryptionResultFailure

      expect(decryptResult.success).toBe(false)
      expect(decryptResult.error).toBe(EncryptionError.DecryptionFailed)
    })
  })
})
