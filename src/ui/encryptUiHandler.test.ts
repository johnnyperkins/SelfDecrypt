// @vitest-environment happy-dom

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { encryptFile } from '../services/encryptionService'
import { capturePageState } from '../snapshot'
import encryptTemplate from '../templates/encryptTemplate.html?raw'
import { getEncryptPageElements, getRequiredElement } from '../utils/dom'
import { createEncryptHandler } from './encryptUiHandler'

vi.mock('../services/encryptionService', () => ({
  encryptFile: vi.fn(),
}))

const encryptFileMock = vi.mocked(encryptFile)

const SELF_HTML =
  '<!DOCTYPE html>\n<html><head></head><body><h1>App</h1></body></html>'

const setSelectedFile = (input: HTMLInputElement, file: File | null): void => {
  Object.defineProperty(input, 'files', {
    configurable: true,
    value: file ? [file] : [],
  })
}

const buildHandler = (getSelfHtml = vi.fn().mockResolvedValue(SELF_HTML)) => {
  const elements = getEncryptPageElements()
  const handler = createEncryptHandler({ ...elements, getSelfHtml })
  return { elements, handler, getSelfHtml }
}

const flushMacrotasks = (): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, 0))

// Reads the embedded payload out of a generated clone via the production
// extraction path (capturePageState) instead of a bespoke string slicer.
const readClonePayload = (clone: string) =>
  capturePageState(new DOMParser().parseFromString(clone, 'text/html'))
    .payloadResult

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

  it('embeds the payload into the self HTML and shows the download link on success', async () => {
    encryptFileMock.mockResolvedValue({
      success: true,
      value: new Uint8Array([1, 2, 3]),
    })
    const blobs: Blob[] = []
    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
      blobs.push(blob as Blob)
      return 'blob:test'
    })

    const { elements, handler } = buildHandler()
    setSelectedFile(elements.fileInput, new File(['data'], 'secret.txt'))
    elements.passwordInput.value = 'pw'

    await handler()

    expect(encryptFileMock).toHaveBeenCalledOnce()
    expect(elements.downloadLinkContainer.style.display).toBe('block')
    expect(elements.downloadLink.download).toBe('SelfDecrypt.html')
    expect(elements.passwordInput.value).toBe('')

    const cloneText = await blobs[0].text()
    expect(cloneText).toContain('id="payload"')
    const parsed = readClonePayload(cloneText)
    expect(parsed.kind).toBe('present')
    if (parsed.kind === 'present') {
      expect(parsed.payload.filename).toBe('secret.txt')
    }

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

  it('surfaces a getSelfHtml failure as an inline error', async () => {
    encryptFileMock.mockResolvedValue({
      success: true,
      value: new Uint8Array([1, 2, 3]),
    })
    const getSelfHtml = vi.fn().mockRejectedValue(new Error('no dev server'))
    const { elements, handler } = buildHandler(getSelfHtml)
    setSelectedFile(elements.fileInput, new File(['data'], 'secret.txt'))
    elements.passwordInput.value = 'pw'

    await handler()

    const error = getRequiredElement<HTMLParagraphElement>('errorMessage')
    expect(error.hidden).toBe(false)
    expect(error.textContent).toMatch(/self-decrypting file/i)
    expect(elements.encryptButton.disabled).toBe(false)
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
