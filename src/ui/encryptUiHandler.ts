import { getSelfHtmlOrShowError } from '../selfHtml'
import { encryptFile } from '../services/encryptionService'
import { insertPayloadIntoSnapshot } from '../snapshot'
import {
  clearError,
  clearStatus,
  createDownloadLink,
  showError,
  showStatus,
} from '../utils/dom'
import { uint8ArrayToBase64 } from '../utils/encoding'
import { withButtonLoading } from './withButtonLoading'

type EncryptHandlerOptions = {
  fileInput: HTMLInputElement
  passwordInput: HTMLInputElement
  downloadLinkContainer: HTMLDivElement
  downloadLink: HTMLAnchorElement
  encryptButton: HTMLButtonElement
  getSelfHtml: () => Promise<string>
}

export const createEncryptHandler =
  ({
    fileInput,
    passwordInput,
    downloadLinkContainer,
    downloadLink,
    encryptButton,
    getSelfHtml,
  }: EncryptHandlerOptions) =>
  async () => {
    clearError()
    clearStatus()

    const file = fileInput.files?.[0]
    const password = passwordInput.value

    if (!file || !password) {
      showError('Please select a file and enter a password')
      return
    }

    await withButtonLoading(
      encryptButton,
      { idle: 'Encrypt File', loading: 'Encrypting...' },
      async () => {
        // Encryption and self-HTML retrieval are independent, so they run in
        // parallel (in dev the first getSelfHtml call triggers a full build).
        const selfHtmlPromise = getSelfHtml()
        selfHtmlPromise.catch(() => {}) // handled below; avoids an unhandled rejection if encryption fails first

        const encryptResult = await encryptFile(file, password)

        if (!encryptResult.success) {
          showError('Encryption failed. See console for details')
          return
        }

        const selfHtml = await getSelfHtmlOrShowError(
          selfHtmlPromise,
          'Could not build the self-decrypting file. See console for details',
        )
        if (selfHtml === null) {
          return
        }

        const clone = insertPayloadIntoSnapshot(selfHtml, {
          filename: file.name,
          ciphertext: uint8ArrayToBase64(encryptResult.value),
        })

        createDownloadLink(
          clone,
          'SelfDecrypt.html',
          downloadLink,
          downloadLinkContainer,
        )

        passwordInput.value = ''
        showStatus('Encrypted - download ready below')
      },
    )
  }
