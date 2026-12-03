import { getSelfHtml, getSelfHtmlOrShowError } from './selfHtml'
import decryptTemplate from './templates/decryptTemplate.html?raw'
import encryptTemplate from './templates/encryptTemplate.html?raw'
import { renderTemplate } from './templates/render'
import { createDecryptHandler } from './ui/decryptUiHandler'
import { bindDropzone, guardPageDrops } from './ui/dropzone'
import { createEncryptHandler } from './ui/encryptUiHandler'
import { bindPasswordStrengthHint } from './ui/passwordStrengthHint'
import { bindPasswordToggle } from './ui/passwordToggle'
import {
  clearError,
  formatFileSize,
  getDecryptPageElements,
  getEncryptPageElements,
  getRequiredElement,
  initiateDownload,
  releaseDownloadLink,
  showError,
} from './utils/dom'
import { approximateBase64Bytes } from './utils/encoding'
import type { Payload, PayloadReadResult } from './utils/payload'

// Enter routes through the button rather than calling the handler directly, so
// it inherits every guard a click already gets - including the in-flight check
// in withButtonLoading. Auto-repeat is ignored: a key still held when the run
// finishes would otherwise submit the now-empty field, replacing the result
// with a "please enter a password" error.
const submitOnEnter = (
  input: HTMLInputElement,
  button: HTMLButtonElement,
): void => {
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.repeat) {
      button.click()
    }
  })
}

// Renders exactly one template into #app. Because only one template lives in
// the DOM at a time, duplicate-ID concerns and stale messages are moot -
// swapping innerHTML clears everything the previous mode wrote. The live
// regions deliberately sit outside #app so the swap does not destroy them.
export const boot = (
  payloadResult: PayloadReadResult,
  snapshot: string,
): void => {
  // Once per page load, not per mode swap - these are document-level.
  guardPageDrops()

  const showDecryptUi = (payload: Payload): void => {
    getRequiredElement('app').innerHTML = renderTemplate(decryptTemplate)

    const {
      decryptPasswordInput,
      decryptButton,
      decryptVaultInfo,
      decryptResults,
    } = getDecryptPageElements()

    // The base64 ciphertext is the only size signal available pre-decrypt.
    const approximateBytes = approximateBase64Bytes(payload.ciphertext)
    decryptVaultInfo.textContent = `Encrypted vault (${formatFileSize(approximateBytes)})`

    const handleDecrypt = createDecryptHandler({
      decryptPasswordInput,
      decryptButton,
      decryptResults,
      payload,
    })

    decryptButton.addEventListener('click', handleDecrypt)
    submitOnEnter(decryptPasswordInput, decryptButton)
    // Decrypt mode never shows a boot-time error, so any error on screen is
    // the last attempt's, and a retyped password makes it stale.
    decryptPasswordInput.addEventListener('input', clearError)
    bindPasswordToggle(
      decryptPasswordInput,
      getRequiredElement<HTMLButtonElement>('decryptPasswordToggle'),
    )

    getRequiredElement<HTMLAnchorElement>('switchToEncrypt').addEventListener(
      'click',
      (event) => {
        event.preventDefault()
        showEncryptUi()
      },
    )

    decryptPasswordInput.focus()
  }

  const showEncryptUi = (): void => {
    getRequiredElement('app').innerHTML = renderTemplate(encryptTemplate)

    const {
      fileInput,
      textInput,
      passwordInput,
      encryptButton,
      selectedFilesList,
      downloadLinkContainer,
      downloadLink,
    } = getEncryptPageElements()

    const {
      handleEncrypt,
      handleFilesSelected,
      handleFoldersRejected,
      handleFormEdited,
    } = createEncryptHandler({
      fileInput,
      textInput,
      passwordInput,
      selectedFilesList,
      downloadLinkContainer,
      downloadLink,
      encryptButton,
      getSelfHtml: () => getSelfHtml(snapshot),
    })

    encryptButton.addEventListener('click', handleEncrypt)
    submitOnEnter(passwordInput, encryptButton)
    textInput.addEventListener('input', handleFormEdited)
    passwordInput.addEventListener('input', handleFormEdited)

    fileInput.addEventListener('change', handleFilesSelected)
    bindDropzone(
      getRequiredElement('dropzone'),
      fileInput,
      handleFoldersRejected,
    )
    bindPasswordStrengthHint(passwordInput)
    bindPasswordToggle(
      passwordInput,
      getRequiredElement<HTMLButtonElement>('passwordToggle'),
    )

    // Offered on the hosted page too, not just in a generated file: there the
    // copy is the page itself, but a phone browser has no "save as HTML" that
    // yields a working file, so this link is the only way to take the tool
    // offline from the app.
    const downloadAppLink =
      getRequiredElement<HTMLAnchorElement>('downloadAppLink')
    if (payloadResult.kind === 'none') {
      // "Empty" only means something next to a vault; with nothing encrypted
      // on the page, say what the copy is for instead.
      downloadAppLink.textContent = 'Save this tool for offline use'
    }
    downloadAppLink.addEventListener('click', async (event) => {
      event.preventDefault()
      const html = await getSelfHtmlOrShowError(
        getSelfHtml(snapshot),
        'Could not build a copy of the tool. See console for details',
      )
      if (html !== null) {
        initiateDownload(html, 'SelfDecrypt-empty.html')
      }
    })

    // "Back to decrypt" needs a payload to return to.

    const switchToDecrypt =
      getRequiredElement<HTMLAnchorElement>('switchToDecrypt')
    if (payloadResult.kind === 'present') {
      const { payload } = payloadResult
      switchToDecrypt.hidden = false
      switchToDecrypt.addEventListener('click', (event) => {
        event.preventDefault()
        // The mode swap destroys the link element; without this the blob
        // behind it - a full clone plus ciphertext - stays registered until
        // the page unloads, and every encrypt/switch cycle strands another.
        releaseDownloadLink(downloadLink)
        showDecryptUi(payload)
      })
    }
  }

  if (payloadResult.kind === 'present') {
    showDecryptUi(payloadResult.payload)
  } else {
    showEncryptUi()
    if (payloadResult.kind === 'corrupt') {
      showError('Embedded payload corrupted - file cannot be decrypted.')
    } else if (payloadResult.kind === 'unsupported') {
      // The contents are intact; this copy of the tool just predates the
      // format. Saying "corrupted" here would send someone hunting for a
      // backup they do not need.
      showError(
        `This file uses payload format v${payloadResult.version}, which this copy of the tool cannot read. Open it with a newer SelfDecrypt.`,
      )
    }
  }
}
