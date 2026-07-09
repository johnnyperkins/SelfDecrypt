export const createDownloadLink = (
  fileContent: string,
  fileName: string,
  downloadLink: HTMLAnchorElement,
  downloadLinkContainer: HTMLDivElement,
): void => {
  const blob = new Blob([fileContent], { type: 'text/html' })
  const url = URL.createObjectURL(blob)

  // The object URL is intentionally left alive so it remains valid for the
  // user's click; it is released when the page unloads.
  downloadLink.href = url
  downloadLink.download = fileName
  downloadLinkContainer.style.display = 'block'
}

export const initiateDownload = (data: Uint8Array, filename: string): void => {
  const blob = new Blob([data])
  const url = URL.createObjectURL(blob)
  const downloadLink = document.createElement('a')

  downloadLink.href = url
  downloadLink.download = filename
  document.body.appendChild(downloadLink)
  downloadLink.click()
  document.body.removeChild(downloadLink)
  URL.revokeObjectURL(url)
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
  passwordInput: getRequiredElement<HTMLInputElement>('passwordInput'),
  encryptButton: getRequiredElement<HTMLButtonElement>('encryptButton'),
  downloadLinkContainer: getRequiredElement<HTMLDivElement>(
    'downloadLinkContainer',
  ),
  downloadLink: getRequiredElement<HTMLAnchorElement>('downloadLink'),
})

export const getDecryptPageElements = () => ({
  decryptPasswordInput: getRequiredElement<HTMLInputElement>('decryptPassword'),
  decryptButton: getRequiredElement<HTMLButtonElement>('decryptButton'),
})

export const showError = (message: string): void => {
  const errorMessage = getRequiredElement<HTMLParagraphElement>('errorMessage')
  errorMessage.textContent = message
  errorMessage.hidden = false
}

export const clearError = (): void => {
  const errorMessage = getRequiredElement<HTMLParagraphElement>('errorMessage')
  errorMessage.textContent = ''
  errorMessage.hidden = true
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
