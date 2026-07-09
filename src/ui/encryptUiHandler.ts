import { encryptFile } from '../services/encryptionService'
import { clearError, createDownloadLink, showError } from '../utils/dom'
import { uint8ArrayToBase64 } from '../utils/encoding'
import { hydrateTemplate } from '../utils/template'
import { withButtonLoading } from './withButtonLoading'

import decryptScripts from '../injectedScripts/decrypt-bundle.js?raw'
import decryptTemplate from '../templates/decryptTemplate.html?raw'
import styles from '../style.css?raw'

type EncryptHandlerOptions = {
  fileInput: HTMLInputElement
  passwordInput: HTMLInputElement
  downloadLinkContainer: HTMLDivElement
  downloadLink: HTMLAnchorElement
  encryptButton: HTMLButtonElement
}

export const createEncryptHandler =
  ({
    fileInput,
    passwordInput,
    downloadLinkContainer,
    downloadLink,
    encryptButton,
  }: EncryptHandlerOptions) =>
  async () => {
    clearError()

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
        const encryptResult = await encryptFile(file, password)

        if (!encryptResult.success) {
          showError('Encryption failed. See console for details')
          return
        }

        const encryptResultBase64 = uint8ArrayToBase64(encryptResult.value)

        const hydratedTemplate = hydrateTemplate(decryptTemplate, {
          REPLACE_WITH_SCRIPT_BUNDLE: decryptScripts,
          REPLACE_WITH_STYLES: `<style>${styles}</style>`,
          REPLACE_WITH_ORIGINAL_FILENAME: file.name,
          REPLACE_WITH_ENCRYPTED_DATA: encryptResultBase64,
        })

        createDownloadLink(
          hydratedTemplate,
          'SelfDecrypt.html',
          downloadLink,
          downloadLinkContainer,
        )

        passwordInput.value = ''
      },
    )
  }
