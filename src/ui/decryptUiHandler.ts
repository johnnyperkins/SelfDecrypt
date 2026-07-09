import { decryptFile } from '../services/encryptionService'
import {
  clearError,
  clearStatus,
  initiateDownload,
  showError,
  showStatus,
} from '../utils/dom'
import { base64ToUint8Array } from '../utils/encoding'
import type { Payload } from '../utils/payload'
import { withButtonLoading } from './withButtonLoading'

type DecryptHandlerOptions = {
  decryptPasswordInput: HTMLInputElement
  decryptButton: HTMLButtonElement
  payload: Payload
}

const DECRYPTION_FAILED_MESSAGE =
  'Decryption failed. Incorrect password or corrupted file'

export const createDecryptHandler =
  ({ decryptPasswordInput, decryptButton, payload }: DecryptHandlerOptions) =>
  async () => {
    clearError()
    clearStatus()

    const decryptPassword = decryptPasswordInput.value
    if (!decryptPassword) {
      showError('Please enter the decryption password')
      return
    }

    await withButtonLoading(
      decryptButton,
      { idle: 'Decrypt File', loading: 'Decrypting...' },
      async () => {
        // atob throws on malformed base64, so a corrupted payload is funnelled
        // into the same inline-error path as a wrong password.
        let ciphertextBytes: Uint8Array
        try {
          ciphertextBytes = base64ToUint8Array(payload.ciphertext)
        } catch {
          showError(DECRYPTION_FAILED_MESSAGE)
          return
        }

        const decryptResult = await decryptFile(
          ciphertextBytes,
          decryptPassword,
        )

        if (decryptResult.success) {
          initiateDownload(decryptResult.value, payload.filename)
          decryptPasswordInput.value = ''
          showStatus('Decrypted - download started')
        } else {
          showError(DECRYPTION_FAILED_MESSAGE)
        }
      },
    )
  }
