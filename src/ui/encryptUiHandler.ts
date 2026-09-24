import { getSelfHtmlOrShowError } from '../selfHtml'
import { encryptBytes } from '../services/encryptionService'
import { insertPayloadIntoSnapshot } from '../snapshot'
import type { ContainerEntry } from '../utils/container'
import { encodeContainer } from '../utils/container'
import {
  clearError,
  clearOutput,
  createDownloadLink,
  createFileListItem,
  releaseDownloadLink,
  showError,
  showStatus,
} from '../utils/dom'
import { uint8ArrayToBase64 } from '../utils/encoding'
import { makePayload } from '../utils/payload'
import { withButtonLoading } from './withButtonLoading'

type EncryptHandlerOptions = {
  fileInput: HTMLInputElement
  textInput: HTMLTextAreaElement
  passwordInput: HTMLInputElement
  selectedFilesList: HTMLUListElement
  downloadLinkContainer: HTMLDivElement
  downloadLink: HTMLAnchorElement
  encryptButton: HTMLButtonElement
  getSelfHtml: () => Promise<string>
}

export type EncryptHandler = {
  handleFilesSelected: () => void
  handleEncrypt: () => Promise<void>
  handleFormEdited: () => void
}

export const createEncryptHandler = ({
  fileInput,
  textInput,
  passwordInput,
  selectedFilesList,
  downloadLinkContainer,
  downloadLink,
  encryptButton,
  getSelfHtml,
}: EncryptHandlerOptions): EncryptHandler => {
  // Files accumulate across picker invocations; the input is reset after each
  // pick so selecting the same file twice still fires a change event.
  const selectedFiles: File[] = []

  // An error from the last attempt describes a form that no longer exists
  // once the user has changed it - "add at least one file" sitting under a
  // freshly added file reads as if the add did not take. Only an attempt's
  // error is dismissed this way: one boot showed on load (a corrupt payload)
  // is about the file, not the form, and must outlive any typing.
  let attemptErrorShowing = false

  const handleFormEdited = (): void => {
    if (attemptErrorShowing) {
      attemptErrorShowing = false
      clearError()
    }
  }

  const renderFileList = (): void => {
    selectedFilesList.innerHTML = ''
    selectedFilesList.hidden = selectedFiles.length === 0

    for (const file of selectedFiles) {
      const item = createFileListItem(file.name, file.size, {
        label: 'Remove',
        onClick: () => {
          selectedFiles.splice(selectedFiles.indexOf(file), 1)
          renderFileList()
          handleFormEdited()
        },
      })
      selectedFilesList.appendChild(item)
    }
  }

  const handleFilesSelected = (): void => {
    for (const file of fileInput.files ?? []) {
      // A re-added name replaces the previous pick instead of duplicating it.
      const existingIndex = selectedFiles.findIndex(
        (existing) => existing.name === file.name,
      )
      if (existingIndex === -1) {
        selectedFiles.push(file)
      } else {
        selectedFiles[existingIndex] = file
      }
    }
    fileInput.value = ''
    renderFileList()
    handleFormEdited()
  }

  const handleEncrypt = async (): Promise<void> => {
    // A link left over from an earlier encrypt points at the previous vault -
    // leaving it up next to a fresh error is how the wrong file gets sent.
    clearOutput(downloadLinkContainer)
    releaseDownloadLink(downloadLink)
    attemptErrorShowing = true

    const text = textInput.value
    const hasText = text.trim() !== ''
    const password = passwordInput.value

    if (selectedFiles.length === 0 && !hasText) {
      showError('Please add at least one file or a text note')
      return
    }
    if (!password) {
      showError('Please enter a password')
      return
    }

    await withButtonLoading(
      encryptButton,
      { idle: 'Encrypt', loading: 'Encrypting...' },
      async () => {
        // Encryption and self-HTML retrieval are independent, so they run in
        // parallel (in dev the first getSelfHtml call triggers a full build).
        const selfHtmlPromise = getSelfHtml()
        selfHtmlPromise.catch(() => {}) // handled below; avoids an unhandled rejection if encryption fails first

        const entries: ContainerEntry[] = []
        if (hasText) {
          entries.push({
            type: 'text',
            name: '',
            data: new TextEncoder().encode(text),
          })
        }
        for (const file of selectedFiles) {
          let buffer: ArrayBuffer
          try {
            buffer = await file.arrayBuffer()
          } catch (error) {
            // File objects outlive the picker here, and the browser rejects
            // the read if the file on disk changed or vanished in between.
            console.error(error)
            showError(
              `Could not read "${file.name}". It may have moved or changed since it was selected - remove it and add it again`,
            )
            return
          }
          entries.push({
            type: 'file',
            name: file.name,
            data: new Uint8Array(buffer),
          })
        }

        const encryptResult = await encryptBytes(
          encodeContainer(entries),
          password,
        )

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

        // The user may have switched modes while scrypt ran: the encrypt UI
        // is gone, and a download link created on the detached anchor would
        // strand its blob past every release path.
        if (!downloadLink.isConnected) {
          return
        }

        const clone = insertPayloadIntoSnapshot(
          selfHtml,
          makePayload(uint8ArrayToBase64(encryptResult.value)),
        )

        createDownloadLink(
          clone,
          'SelfDecrypt.html',
          downloadLink,
          downloadLinkContainer,
        )

        passwordInput.value = ''
        // Through the event the hint listens for, so "the hint tracks the
        // field" stays a single rule with a single sync path.
        passwordInput.dispatchEvent(new Event('input'))
        showStatus('Encrypted - download ready below')
      },
    )
  }

  return { handleFilesSelected, handleEncrypt, handleFormEdited }
}
