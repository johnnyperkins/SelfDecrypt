// @vitest-environment happy-dom

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { decryptFile } from '../services/encryptionService'
import { getRequiredElement } from '../utils/dom'
import { uint8ArrayToBase64 } from '../utils/encoding'
import { createDecryptHandler } from './decryptUiHandler'

vi.mock('../services/encryptionService', () => ({
  decryptFile: vi.fn(),
}))

const decryptFileMock = vi.mocked(decryptFile)

const decryptDom = `
  <input type="password" id="decryptPassword">
  <button id="decryptButton">Decrypt File</button>
  <p id="errorMessage" class="error" hidden></p>
  <p id="statusMessage" class="status" hidden></p>
`

const buildHandler = (originalFilename = 'secret.txt') => {
  const decryptPasswordInput =
    getRequiredElement<HTMLInputElement>('decryptPassword')
  const decryptButton = getRequiredElement<HTMLButtonElement>('decryptButton')
  const base64Ciphertext = uint8ArrayToBase64(new Uint8Array([1, 2, 3]))
  const handler = createDecryptHandler({
    decryptPasswordInput,
    decryptButton,
    base64Ciphertext,
    originalFilename,
  })
  return { decryptPasswordInput, decryptButton, handler }
}

const flushMacrotasks = (): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, 0))

describe('createDecryptHandler', () => {
  beforeEach(() => {
    document.body.innerHTML = decryptDom
    vi.clearAllMocks()
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:test')
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
  })

  it('shows an inline error when no password is entered', async () => {
    const { handler } = buildHandler()

    await handler()

    const error = getRequiredElement<HTMLParagraphElement>('errorMessage')
    expect(error.hidden).toBe(false)
    expect(error.textContent).toMatch(/enter the decryption password/i)
    expect(decryptFileMock).not.toHaveBeenCalled()
  })

  it('triggers a download, clears the password and shows status on success', async () => {
    decryptFileMock.mockResolvedValue({
      success: true,
      value: new Uint8Array([9, 8, 7]),
    })
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click')
    const { decryptPasswordInput, handler } = buildHandler('report.pdf')
    decryptPasswordInput.value = 'pw'

    await handler()

    expect(decryptFileMock).toHaveBeenCalledOnce()
    expect(clickSpy).toHaveBeenCalled()
    expect(decryptPasswordInput.value).toBe('')

    const status = getRequiredElement<HTMLParagraphElement>('statusMessage')
    expect(status.hidden).toBe(false)
    expect(status.textContent).toMatch(/decrypted/i)
  })

  it('shows an error and re-enables the button on decryption failure', async () => {
    decryptFileMock.mockResolvedValue({
      success: false,
      error: 'DecryptionFailed' as never,
    })
    const { decryptPasswordInput, decryptButton, handler } = buildHandler()
    decryptPasswordInput.value = 'wrong'

    await handler()

    const error = getRequiredElement<HTMLParagraphElement>('errorMessage')
    expect(error.hidden).toBe(false)
    expect(error.textContent).toMatch(/incorrect password/i)
    expect(decryptButton.disabled).toBe(false)
  })

  it('disables the button during the operation and re-enables it after', async () => {
    let resolveDecrypt: (v: {
      success: true
      value: Uint8Array
    }) => void = () => {}
    decryptFileMock.mockReturnValue(
      new Promise((resolve) => {
        resolveDecrypt = resolve
      }),
    )
    const { decryptPasswordInput, decryptButton, handler } = buildHandler()
    decryptPasswordInput.value = 'pw'

    const pending = handler()
    await flushMacrotasks()
    expect(decryptButton.disabled).toBe(true)

    resolveDecrypt({ success: true, value: new Uint8Array([1]) })
    await pending
    expect(decryptButton.disabled).toBe(false)
  })
})
