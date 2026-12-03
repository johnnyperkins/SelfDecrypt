import { decryptBytes } from '../services/encryptionService'
import type { ContainerEntry } from '../utils/container'
import { decodeContainer } from '../utils/container'
import {
  clearOutput,
  createFileListItem,
  initiateDownload,
  showError,
  showStatus,
} from '../utils/dom'
import { base64ToUint8Array } from '../utils/encoding'
import { sanitizeFilename } from '../utils/filename'
import type { Payload } from '../utils/payload'
import { withButtonLoading } from './withButtonLoading'

type DecryptHandlerOptions = {
  decryptPasswordInput: HTMLInputElement
  decryptButton: HTMLButtonElement
  decryptResults: HTMLDivElement
  payload: Payload
}

const DECRYPTION_FAILED_MESSAGE =
  'Decryption failed. Incorrect password or corrupted file'

const COPY_FEEDBACK_MS = 2000

const renderTextEntry = (entry: ContainerEntry): HTMLElement => {
  const wrapper = document.createElement('div')

  const pre = document.createElement('pre')
  const text = new TextDecoder().decode(entry.data)
  pre.textContent = text

  const copyButton = document.createElement('button')
  copyButton.type = 'button'
  copyButton.className = 'small-button'
  copyButton.textContent = 'Copy'
  let resetLabel: ReturnType<typeof setTimeout> | undefined
  copyButton.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(text)
      copyButton.textContent = 'Copied'
    } catch {
      // Clipboard access can be unavailable (permissions, file:// contexts).
      // The text stays visible and selectable, so just say so.
      copyButton.textContent = 'Copy failed - select manually'
    }
    // Back to its idle label, so a second copy - after the clipboard has been
    // overwritten elsewhere - does not look like it already happened.
    clearTimeout(resetLabel)
    resetLabel = setTimeout(() => {
      copyButton.textContent = 'Copy'
    }, COPY_FEEDBACK_MS)
  })

  wrapper.append(pre, copyButton)
  return wrapper
}

const renderFileEntries = (entries: ContainerEntry[]): HTMLElement => {
  const list = document.createElement('ul')
  list.className = 'file-list'

  for (const entry of entries) {
    const item = createFileListItem(entry.name, entry.data.length, {
      label: 'Download',
      onClick: () => {
        initiateDownload(entry.data, entry.name)
      },
    })
    list.appendChild(item)
  }

  return list
}

export const createDecryptHandler =
  ({
    decryptPasswordInput,
    decryptButton,
    decryptResults,
    payload,
  }: DecryptHandlerOptions) =>
  async () => {
    clearOutput(decryptResults)
    decryptResults.replaceChildren()

    const decryptPassword = decryptPasswordInput.value
    if (!decryptPassword) {
      showError('Please enter the decryption password')
      return
    }

    await withButtonLoading(
      decryptButton,
      { idle: 'Decrypt', loading: 'Decrypting...' },
      async () => {
        // base64ToUint8Array throws on malformed input, so a corrupted payload
        // is funnelled into the same inline-error path as a wrong password.
        let ciphertextBytes: Uint8Array
        try {
          ciphertextBytes = base64ToUint8Array(payload.ciphertext)
        } catch {
          showError(DECRYPTION_FAILED_MESSAGE)
          return
        }

        const decryptResult = await decryptBytes(
          ciphertextBytes,
          decryptPassword,
        )

        // The user may have switched to encrypt mode while this ran. The
        // messages are looked up by id, so carrying on would report this
        // decrypt on the encrypt form and fire a download nobody is waiting
        // for.
        if (!decryptResults.isConnected) {
          return
        }

        if (!decryptResult.success) {
          showError(DECRYPTION_FAILED_MESSAGE)
          return
        }

        let entries: ContainerEntry[]
        try {
          // Names are sanitized once, here, where vault contents enter the
          // app. Every consumer downstream - the list, the download, anything
          // added later - then sees the same name the save dialog will offer.
          entries = decodeContainer(decryptResult.value).map((entry) => ({
            ...entry,
            name: sanitizeFilename(entry.name),
          }))
        } catch {
          showError(DECRYPTION_FAILED_MESSAGE)
          return
        }

        const textEntries = entries.filter((entry) => entry.type === 'text')
        const fileEntries = entries.filter((entry) => entry.type === 'file')

        for (const entry of textEntries) {
          decryptResults.appendChild(renderTextEntry(entry))
        }
        if (fileEntries.length > 0) {
          decryptResults.appendChild(renderFileEntries(fileEntries))
        }
        decryptResults.hidden = false

        // Parity with the old single-file behavior: a vault holding exactly
        // one file and nothing else downloads immediately.
        const autoDownload =
          fileEntries.length === 1 && textEntries.length === 0
        if (autoDownload) {
          initiateDownload(fileEntries[0].data, fileEntries[0].name)
        }

        decryptPasswordInput.value = ''
        showStatus(
          autoDownload
            ? 'Decrypted - download started'
            : 'Decrypted - contents below',
        )
      },
    )
  }
