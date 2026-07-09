import encryptTemplate from './templates/encryptTemplate.html?raw'
import { createEncryptHandler } from './ui/encryptUiHandler'
import { formatFileSize, getEncryptPageElements } from './utils/dom'
import './style.css'

document.querySelector<HTMLDivElement>('body')!.innerHTML = encryptTemplate

document.addEventListener('DOMContentLoaded', () => {
  const {
    fileInput,
    passwordInput,
    encryptButton,
    selectedFileInfo,
    downloadLinkContainer,
    downloadLink,
  } = getEncryptPageElements()

  const handleEncrypt = createEncryptHandler({
    fileInput,
    passwordInput,
    downloadLinkContainer,
    downloadLink,
    encryptButton,
  })

  encryptButton.addEventListener('click', handleEncrypt)

  passwordInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      handleEncrypt()
    }
  })

  fileInput.addEventListener('change', () => {
    const file = fileInput.files?.[0]
    selectedFileInfo.textContent = file
      ? `${file.name} (${formatFileSize(file.size)})`
      : ''
    selectedFileInfo.hidden = !file
  })
})
