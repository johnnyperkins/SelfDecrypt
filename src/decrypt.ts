import { createDecryptHandler } from './ui/decryptUiHandler'
import { getDecryptPageElements } from './utils/dom'

document.addEventListener('DOMContentLoaded', () => {
  const { decryptPasswordInput, decryptButton } = getDecryptPageElements()
  const base64Ciphertext = window.base64Ciphertext
  const originalFilename = window.originalFilename

  const handleDecrypt = createDecryptHandler({
    decryptPasswordInput,
    decryptButton,
    base64Ciphertext,
    originalFilename,
  })

  decryptButton.addEventListener('click', handleDecrypt)

  decryptPasswordInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      handleDecrypt()
    }
  })

  decryptPasswordInput.focus()
})
