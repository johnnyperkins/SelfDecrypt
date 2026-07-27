import { sanitizeFilename } from './filename'

// Revoking an object URL or tearing down its anchor too soon after a click can
// cancel the download before the browser has grabbed the blob - a known race,
// worst on mobile. Every teardown here waits out this margin.
const CLEANUP_DELAY_MS = 40_000

const deferCleanup = (cleanup: () => void): void => {
  setTimeout(cleanup, CLEANUP_DELAY_MS)
}

// Drops the artifact behind a download link. Each artifact is a full copy of
// the app plus its ciphertext, so a superseded one is expensive to hold.
export const releaseDownloadLink = (downloadLink: HTMLAnchorElement): void => {
  const url = downloadLink.href
  if (!url.startsWith('blob:')) {
    return
  }
  downloadLink.removeAttribute('href')
  deferCleanup(() => URL.revokeObjectURL(url))
}

export const createDownloadLink = (
  fileContent: string,
  fileName: string,
  downloadLink: HTMLAnchorElement,
  downloadLinkContainer: HTMLDivElement,
): void => {
  releaseDownloadLink(downloadLink)

  const blob = new Blob([fileContent], { type: 'text/html' })
  downloadLink.href = URL.createObjectURL(blob)
  downloadLink.download = sanitizeFilename(fileName)
  downloadLinkContainer.hidden = false
}

export const initiateDownload = (data: BlobPart, filename: string): void => {
  const blob = new Blob([data])
  const url = URL.createObjectURL(blob)
  const downloadLink = document.createElement('a')

  downloadLink.href = url
  downloadLink.download = sanitizeFilename(filename)
  document.body.appendChild(downloadLink)
  downloadLink.click()

  deferCleanup(() => {
    downloadLink.remove()
    URL.revokeObjectURL(url)
  })
}

export const getRequiredElement = <T extends HTMLElement>(id: string): T => {
  const element = document.getElementById(id)
  if (!element) {
    throw new Error(`Missing element #${id}`)
  }
  return element as T
}

export const getEncryptPageElements = () => ({
  fileInput: getRequiredElement<HTMLInputElement>('fileInput'),
  textInput: getRequiredElement<HTMLTextAreaElement>('textInput'),
  passwordInput: getRequiredElement<HTMLInputElement>('passwordInput'),
  encryptButton: getRequiredElement<HTMLButtonElement>('encryptButton'),
  selectedFilesList: getRequiredElement<HTMLUListElement>('selectedFilesList'),
  downloadLinkContainer: getRequiredElement<HTMLDivElement>(
    'downloadLinkContainer',
  ),
  downloadLink: getRequiredElement<HTMLAnchorElement>('downloadLink'),
})

export const getDecryptPageElements = () => ({
  decryptPasswordInput: getRequiredElement<HTMLInputElement>('decryptPassword'),
  decryptButton: getRequiredElement<HTMLButtonElement>('decryptButton'),
  decryptVaultInfo: getRequiredElement<HTMLElement>('decryptVaultInfo'),
  decryptResults: getRequiredElement<HTMLDivElement>('decryptResults'),
})

// Element-based rather than id-based so callers that already hold a reference
// (the password-strength hint) get the same show/hide semantics instead of
// growing a third copy that drifts - notably clearing the text, not just
// hiding it, so nothing stale is left in the DOM.
export const setMessage = (element: HTMLElement, message: string): void => {
  element.textContent = message
  element.hidden = false
}

export const hideMessage = (element: HTMLElement): void => {
  element.textContent = ''
  element.hidden = true
}

// The visible message lives inside the swapped template, which makes it
// useless as a live region: it is re-created on every mode swap and appears
// already populated, and `hidden` is display:none, which drops it from the
// accessibility tree entirely. The announcement therefore goes to a separate
// element in index.html that is present from load and never replaced. See the
// comment there.
const announce = (regionId: string, message: string): void => {
  getRequiredElement(regionId).textContent = message
}

export const showError = (message: string): void => {
  setMessage(getRequiredElement('errorMessage'), message)
  announce('liveAlert', message)
}

export const clearError = (): void => {
  hideMessage(getRequiredElement('errorMessage'))
  announce('liveAlert', '')
}

export const showStatus = (message: string): void => {
  setMessage(getRequiredElement('statusMessage'), message)
  announce('liveStatus', message)
}

export const clearStatus = (): void => {
  hideMessage(getRequiredElement('statusMessage'))
  announce('liveStatus', '')
}

// Wipes what the previous attempt left on screen. Every handler opens with
// this: output left standing beside a fresh error reads as if the failed
// attempt succeeded. Clearing the three surfaces separately is how they drift.
export const clearOutput = (outputRegion: HTMLElement): void => {
  clearError()
  clearStatus()
  outputRegion.hidden = true
}

export const formatFileSize = (bytes: number): string => {
  if (bytes < 1024) {
    return `${bytes} B`
  }
  const units = ['KB', 'MB', 'GB', 'TB']
  let size = bytes / 1024
  let unitIndex = 0
  while (size >= 1024 && unitIndex < units.length - 1) {
    size /= 1024
    unitIndex++
  }
  return `${size.toFixed(1)} ${units[unitIndex]}`
}

export const createFileListItem = (
  name: string,
  sizeBytes: number,
  action: { label: string; onClick: () => void },
): HTMLLIElement => {
  const item = document.createElement('li')

  const nameSpan = document.createElement('span')
  nameSpan.className = 'file-name'
  nameSpan.textContent = name

  const sizeSpan = document.createElement('span')
  sizeSpan.className = 'file-size'
  sizeSpan.textContent = formatFileSize(sizeBytes)

  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'small-button'
  button.textContent = action.label
  button.addEventListener('click', action.onClick)

  item.append(nameSpan, sizeSpan, button)
  return item
}

export type ButtonLoadingTexts = { idle: string; loading: string }

export const setButtonLoading = (
  button: HTMLButtonElement,
  loading: boolean,
  texts: ButtonLoadingTexts,
): void => {
  button.textContent = loading ? texts.loading : texts.idle
  button.disabled = loading
}
