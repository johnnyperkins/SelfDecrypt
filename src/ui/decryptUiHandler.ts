import { decryptFile } from '../services/encryptionService'
import {
  clearError,
  clearStatus,
  initiateDownload,
  showError,
  showStatus,
} from '../utils/dom'
import { base64ToUint8Array } from '../utils/encoding'
import { withButtonLoading } from './withButtonLoading'

type DecryptHandlerOptions = {
  decryptPasswordInput: HTMLInputElement
  decryptButton: HTMLButtonElement
  base64Ciphertext: string
  originalFilename: string
}

export const createDecryptHandler =
  ({
    decryptPasswordInput,
    decryptButton,
    base64Ciphertext,
    originalFilename,
  }: DecryptHandlerOptions) =>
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
        const ciphertextBytes = base64ToUint8Array(base64Ciphertext)
        const decryptResult = await decryptFile(
          ciphertextBytes,
          decryptPassword,
        )

        if (decryptResult.success) {
          initiateDownload(decryptResult.value, originalFilename)
          decryptPasswordInput.value = ''
          showStatus('Decrypted - download started')
        } else {
          showError('Decryption failed. Incorrect password or corrupted file')
        }
      },
    )
  }
