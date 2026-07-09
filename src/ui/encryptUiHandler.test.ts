// @vitest-environment happy-dom

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { encryptFile } from '../services/encryptionService'
import encryptTemplate from '../templates/encryptTemplate.html?raw'
import { getEncryptPageElements, getRequiredElement } from '../utils/dom'
import { createEncryptHandler } from './encryptUiHandler'

vi.mock('../services/encryptionService', () => ({
  encryptFile: vi.fn(),
}))

const encryptFileMock = vi.mocked(encryptFile)

const setSelectedFile = (input: HTMLInputElement, file: File | null): void => {
  Object.defineProperty(input, 'files', {
    configurable: true,
    value: file ? [file] : [],
  })
}

const buildHandler = () => {
  const elements = getEncryptPageElements()
  const handler = createEncryptHandler(elements)
  return { elements, handler }
}

const flushMacrotasks = (): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, 0))

describe('createEncryptHandler', () => {
  beforeEach(() => {
    document.body.innerHTML = encryptTemplate
    vi.clearAllMocks()
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:test')
  })

  it('shows an inline error when no file is selected', async () => {
    const { elements, handler } = buildHandler()
    setSelectedFile(elements.fileInput, null)
    elements.passwordInput.value = 'pw'

    await handler()

    const error = getRequiredElement<HTMLParagraphElement>('errorMessage')
    expect(error.hidden).toBe(false)
    expect(error.textContent).toMatch(/select a file/i)
    expect(encryptFileMock).not.toHaveBeenCalled()
  })

  it('shows an inline error when no password is entered', async () => {
    const { elements, handler } = buildHandler()
    setSelectedFile(elements.fileInput, new File(['x'], 'a.txt'))
    elements.passwordInput.value = ''

    await handler()

    const error = getRequiredElement<HTMLParagraphElement>('errorMessage')
    expect(error.hidden).toBe(false)
    expect(encryptFileMock).not.toHaveBeenCalled()
  })

  it('hydrates the template, shows the download link and a status on success', async () => {
    encryptFileMock.mockResolvedValue({
      success: true,
      value: new Uint8Array([1, 2, 3]),
    })
    const { elements, handler } = buildHandler()
    setSelectedFile(elements.fileInput, new File(['data'], 'secret.txt'))
    elements.passwordInput.value = 'pw'

    await handler()

    expect(encryptFileMock).toHaveBeenCalledOnce()
    expect(elements.downloadLinkContainer.style.display).toBe('block')
    expect(elements.downloadLink.download).toBe('SelfDecrypt.html')
    expect(elements.passwordInput.value).toBe('')

    const status = getRequiredElement<HTMLParagraphElement>('statusMessage')
    expect(status.hidden).toBe(false)
    expect(status.textContent).toMatch(/encrypted/i)
  })

  it('shows an error and re-enables the button on encryption failure', async () => {
    encryptFileMock.mockResolvedValue({
      success: false,
      error: 'EncryptionFailed' as never,
    })
    const { elements, handler } = buildHandler()
    setSelectedFile(elements.fileInput, new File(['data'], 'secret.txt'))
    elements.passwordInput.value = 'pw'

    await handler()

    const error = getRequiredElement<HTMLParagraphElement>('errorMessage')
    expect(error.hidden).toBe(false)
    expect(error.textContent).toMatch(/failed/i)
    expect(elements.encryptButton.disabled).toBe(false)
    expect(elements.downloadLinkContainer.style.display).toBe('none')
  })

  it('disables the button during the operation and re-enables it after', async () => {
    let resolveEncrypt: (v: {
      success: true
      value: Uint8Array
    }) => void = () => {}
    encryptFileMock.mockReturnValue(
      new Promise((resolve) => {
        resolveEncrypt = resolve
      }),
    )
    const { elements, handler } = buildHandler()
    setSelectedFile(elements.fileInput, new File(['data'], 'secret.txt'))
    elements.passwordInput.value = 'pw'

    const pending = handler()
    await flushMacrotasks()
    expect(elements.encryptButton.disabled).toBe(true)

    resolveEncrypt({ success: true, value: new Uint8Array([1]) })
    await pending
    expect(elements.encryptButton.disabled).toBe(false)
  })
})
