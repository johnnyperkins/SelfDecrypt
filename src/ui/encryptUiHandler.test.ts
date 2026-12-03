// @vitest-environment happy-dom

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { encryptBytes } from '../services/encryptionService'
import { capturePageState } from '../snapshot'
import decryptTemplate from '../templates/decryptTemplate.html?raw'
import encryptTemplate from '../templates/encryptTemplate.html?raw'
import { mountTemplate } from '../testing/mountTemplate'
import { decodeContainer } from '../utils/container'
import {
  getEncryptPageElements,
  getRequiredElement,
  showError,
} from '../utils/dom'
import { createEncryptHandler } from './encryptUiHandler'
import { yieldToPaint } from './withButtonLoading'

vi.mock('../services/encryptionService', () => ({
  encryptBytes: vi.fn(),
}))

const encryptBytesMock = vi.mocked(encryptBytes)

const SELF_HTML =
  '<!DOCTYPE html>\n<html><head></head><body><h1>App</h1></body></html>'

const setPickerFiles = (input: HTMLInputElement, files: File[]): void => {
  Object.defineProperty(input, 'files', {
    configurable: true,
    value: files,
  })
}

const buildHandler = (getSelfHtml = vi.fn().mockResolvedValue(SELF_HTML)) => {
  const elements = getEncryptPageElements()
  const handlers = createEncryptHandler({ ...elements, getSelfHtml })
  return { elements, ...handlers, getSelfHtml }
}

const pickFiles = (
  elements: ReturnType<typeof getEncryptPageElements>,
  handleFilesSelected: () => void,
  files: File[],
): void => {
  setPickerFiles(elements.fileInput, files)
  handleFilesSelected()
}

// Reads the embedded payload out of a generated clone via the production
// extraction path (capturePageState) instead of a bespoke string slicer.
const readClonePayload = (clone: string) =>
  capturePageState(new DOMParser().parseFromString(clone, 'text/html'))
    .payloadResult

describe('createEncryptHandler', () => {
  beforeEach(() => {
    mountTemplate(encryptTemplate)
    vi.clearAllMocks()
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:test')
  })

  it('shows an inline error when there are no files and no text', async () => {
    const { elements, handleEncrypt } = buildHandler()
    elements.textInput.value = '   '
    elements.passwordInput.value = 'pw'

    await handleEncrypt()

    const error = getRequiredElement<HTMLParagraphElement>('errorMessage')
    expect(error.hidden).toBe(false)
    expect(error.textContent).toMatch(/at least one file or a text note/i)
    expect(encryptBytesMock).not.toHaveBeenCalled()
  })

  it('dismisses an attempt error once the form is edited', async () => {
    const { elements, handleEncrypt, handleFilesSelected, handleFormEdited } =
      buildHandler()
    elements.passwordInput.value = 'pw'
    await handleEncrypt()

    const error = getRequiredElement<HTMLParagraphElement>('errorMessage')
    expect(error.hidden).toBe(false)

    pickFiles(elements, handleFilesSelected, [new File(['x'], 'a.txt')])
    expect(error.hidden).toBe(true)

    // Removing a file is an edit too.
    elements.passwordInput.value = ''
    await handleEncrypt()
    expect(error.hidden).toBe(false)
    elements.selectedFilesList.querySelector('button')!.click()
    expect(error.hidden).toBe(true)

    await handleEncrypt()
    expect(error.hidden).toBe(false)
    handleFormEdited()
    expect(error.hidden).toBe(true)
  })

  it('leaves an error it did not raise alone when the form is edited', () => {
    const { elements, handleFilesSelected, handleFormEdited } = buildHandler()
    showError('Embedded payload corrupted')

    handleFormEdited()
    pickFiles(elements, handleFilesSelected, [new File(['x'], 'a.txt')])

    expect(getRequiredElement('errorMessage').hidden).toBe(false)
  })

  it('shows an inline error when no password is entered', async () => {
    const { elements, handleEncrypt, handleFilesSelected } = buildHandler()
    pickFiles(elements, handleFilesSelected, [new File(['x'], 'a.txt')])
    elements.passwordInput.value = ''

    await handleEncrypt()

    const error = getRequiredElement<HTMLParagraphElement>('errorMessage')
    expect(error.hidden).toBe(false)
    expect(encryptBytesMock).not.toHaveBeenCalled()
  })

  it('accumulates files across picker invocations and renders the list', () => {
    const { elements, handleFilesSelected } = buildHandler()

    pickFiles(elements, handleFilesSelected, [new File(['aa'], 'a.txt')])
    pickFiles(elements, handleFilesSelected, [new File(['bbbb'], 'b.txt')])

    const items = elements.selectedFilesList.querySelectorAll('li')
    expect(elements.selectedFilesList.hidden).toBe(false)
    expect(items).toHaveLength(2)
    expect(items[0].textContent).toContain('a.txt')
    expect(items[0].textContent).toContain('2 B')
    expect(items[1].textContent).toContain('b.txt')
    expect(items[1].textContent).toContain('4 B')
  })

  it('replaces a file when the same name is added again', () => {
    const { elements, handleFilesSelected } = buildHandler()

    pickFiles(elements, handleFilesSelected, [new File(['aa'], 'a.txt')])
    pickFiles(elements, handleFilesSelected, [new File(['aaaaaa'], 'a.txt')])

    const items = elements.selectedFilesList.querySelectorAll('li')
    expect(items).toHaveLength(1)
    expect(items[0].textContent).toContain('6 B')
  })

  it('removes a file from the list via its remove button', () => {
    const { elements, handleFilesSelected } = buildHandler()
    pickFiles(elements, handleFilesSelected, [
      new File(['aa'], 'a.txt'),
      new File(['bb'], 'b.txt'),
    ])

    const removeButtons = elements.selectedFilesList.querySelectorAll('button')
    removeButtons[0].click()

    const items = elements.selectedFilesList.querySelectorAll('li')
    expect(items).toHaveLength(1)
    expect(items[0].textContent).toContain('b.txt')

    elements.selectedFilesList.querySelector('button')?.click()
    expect(elements.selectedFilesList.hidden).toBe(true)
  })

  it('encrypts the files as they stood at the click when one is removed mid-read', async () => {
    encryptBytesMock.mockResolvedValue({
      success: true,
      value: new Uint8Array([1]),
    })
    const { elements, handleEncrypt, handleFilesSelected } = buildHandler()
    const first = new File(['a'], 'a.txt')
    let finishRead!: (buffer: ArrayBuffer) => void
    const readSpy = vi.spyOn(first, 'arrayBuffer').mockReturnValue(
      new Promise((resolve) => {
        finishRead = resolve
      }),
    )
    pickFiles(elements, handleFilesSelected, [
      first,
      new File(['b'], 'b.txt'),
      new File(['c'], 'c.txt'),
    ])
    elements.passwordInput.value = 'pw'

    const run = handleEncrypt()
    await vi.waitFor(() => expect(readSpy).toHaveBeenCalled())
    // Removing the entry being read shifts the live list under the loop; a
    // loop over that list would skip b.txt.
    elements.selectedFilesList.querySelector('button')!.click()
    finishRead(new ArrayBuffer(1))
    await run

    const entries = decodeContainer(encryptBytesMock.mock.calls[0][0])
    expect(entries.map((entry) => entry.name)).toEqual([
      'a.txt',
      'b.txt',
      'c.txt',
    ])
  })

  it('still dismisses an error that arrives after a mid-run edit', async () => {
    const { elements, handleEncrypt, handleFilesSelected, handleFormEdited } =
      buildHandler()
    const file = new File(['a'], 'a.txt')
    let failRead!: (reason: Error) => void
    const readSpy = vi.spyOn(file, 'arrayBuffer').mockReturnValue(
      new Promise((_, reject) => {
        failRead = reject
      }),
    )
    vi.spyOn(console, 'error').mockImplementation(() => {})
    pickFiles(elements, handleFilesSelected, [file])
    elements.passwordInput.value = 'pw'

    const run = handleEncrypt()
    await vi.waitFor(() => expect(readSpy).toHaveBeenCalled())
    handleFormEdited()
    failRead(new Error('file vanished'))
    await run

    const error = getRequiredElement<HTMLParagraphElement>('errorMessage')
    expect(error.hidden).toBe(false)
    handleFormEdited()
    expect(error.hidden).toBe(true)
  })

  it('explains a rejected folder, and drops the explanation on the next edit', () => {
    const { handleFoldersRejected, handleFormEdited } = buildHandler()
    const error = getRequiredElement<HTMLParagraphElement>('errorMessage')

    handleFoldersRejected(['photos'])
    expect(error.hidden).toBe(false)
    expect(error.textContent).toMatch(/^"photos" is a folder/)

    handleFormEdited()
    expect(error.hidden).toBe(true)

    handleFoldersRejected(['photos', 'docs'])
    expect(error.textContent).toMatch(/^"photos", "docs" are folders/)
  })

  it('keeps a late read failure off the form that replaced the encrypt UI', async () => {
    const { elements, handleEncrypt, handleFilesSelected } = buildHandler()
    const file = new File(['a'], 'a.txt')
    let failRead!: (reason: Error) => void
    const readSpy = vi.spyOn(file, 'arrayBuffer').mockReturnValue(
      new Promise((_, reject) => {
        failRead = reject
      }),
    )
    vi.spyOn(console, 'error').mockImplementation(() => {})
    pickFiles(elements, handleFilesSelected, [file])
    elements.passwordInput.value = 'pw'

    const run = handleEncrypt()
    await vi.waitFor(() => expect(readSpy).toHaveBeenCalled())
    // A mode swap re-renders #app: #errorMessage now belongs to the decrypt
    // form.
    mountTemplate(decryptTemplate)
    failRead(new Error('file vanished'))
    await run

    expect(getRequiredElement('errorMessage').hidden).toBe(true)
  })

  it('keeps a late encryption failure off the form that replaced the encrypt UI', async () => {
    let finish!: (result: { success: false }) => void
    encryptBytesMock.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve
      }),
    )
    const { elements, handleEncrypt } = buildHandler()
    elements.textInput.value = 'note'
    elements.passwordInput.value = 'pw'

    const run = handleEncrypt()
    await vi.waitFor(() => expect(encryptBytesMock).toHaveBeenCalled())
    mountTemplate(decryptTemplate)
    finish({ success: false })
    await run

    expect(getRequiredElement('errorMessage').hidden).toBe(true)
  })

  it('encrypts a text-only vault', async () => {
    encryptBytesMock.mockResolvedValue({
      success: true,
      value: new Uint8Array([1, 2, 3]),
    })
    const { elements, handleEncrypt } = buildHandler()
    elements.textInput.value = 'my secret note'
    elements.passwordInput.value = 'pw'

    await handleEncrypt()

    expect(encryptBytesMock).toHaveBeenCalledOnce()
    const entries = decodeContainer(encryptBytesMock.mock.calls[0][0])
    expect(entries).toHaveLength(1)
    expect(entries[0].type).toBe('text')
    expect(entries[0].name).toBe('')
    expect(new TextDecoder().decode(entries[0].data)).toBe('my secret note')
  })

  it('encrypts a mixed vault with the text entry first, then embeds the payload', async () => {
    encryptBytesMock.mockResolvedValue({
      success: true,
      value: new Uint8Array([1, 2, 3]),
    })
    const blobs: Blob[] = []
    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
      blobs.push(blob as Blob)
      return 'blob:test'
    })

    const { elements, handleEncrypt, handleFilesSelected } = buildHandler()
    pickFiles(elements, handleFilesSelected, [
      new File(['data'], 'secret.txt'),
      new File(['more'], 'other.bin'),
    ])
    elements.textInput.value = 'note'
    elements.passwordInput.value = 'pw'

    await handleEncrypt()

    expect(encryptBytesMock).toHaveBeenCalledOnce()
    const entries = decodeContainer(encryptBytesMock.mock.calls[0][0])
    expect(entries.map((entry) => [entry.type, entry.name])).toEqual([
      ['text', ''],
      ['file', 'secret.txt'],
      ['file', 'other.bin'],
    ])
    expect(new TextDecoder().decode(entries[1].data)).toBe('data')

    expect(elements.downloadLinkContainer.hidden).toBe(false)
    expect(elements.downloadLink.download).toBe('SelfDecrypt.html')
    expect(elements.passwordInput.value).toBe('')

    const cloneText = await blobs[0].text()
    expect(cloneText).toContain('id="payload"')
    const parsed = readClonePayload(cloneText)
    expect(parsed.kind).toBe('present')
    if (parsed.kind === 'present') {
      expect(parsed.payload.version).toBe(2)
      expect(parsed.payload.ciphertext.length).toBeGreaterThan(0)
    }

    const status = getRequiredElement<HTMLParagraphElement>('statusMessage')
    expect(status.hidden).toBe(false)
    expect(status.textContent).toMatch(/encrypted/i)
  })

  it('shows an error and re-enables the button on encryption failure', async () => {
    encryptBytesMock.mockResolvedValue({ success: false })
    const { elements, handleEncrypt, handleFilesSelected } = buildHandler()
    pickFiles(elements, handleFilesSelected, [new File(['data'], 'secret.txt')])
    elements.passwordInput.value = 'pw'

    await handleEncrypt()

    const error = getRequiredElement<HTMLParagraphElement>('errorMessage')
    expect(error.hidden).toBe(false)
    expect(error.textContent).toMatch(/failed/i)
    expect(elements.encryptButton.disabled).toBe(false)
    expect(elements.downloadLinkContainer.hidden).toBe(true)
  })

  it('surfaces a getSelfHtml failure as an inline error', async () => {
    encryptBytesMock.mockResolvedValue({
      success: true,
      value: new Uint8Array([1, 2, 3]),
    })
    const getSelfHtml = vi.fn().mockRejectedValue(new Error('no dev server'))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const { elements, handleEncrypt, handleFilesSelected } =
      buildHandler(getSelfHtml)
    pickFiles(elements, handleFilesSelected, [new File(['data'], 'secret.txt')])
    elements.passwordInput.value = 'pw'

    await handleEncrypt()

    const error = getRequiredElement<HTMLParagraphElement>('errorMessage')
    expect(error.hidden).toBe(false)
    expect(error.textContent).toMatch(/self-decrypting file/i)
    expect(elements.encryptButton.disabled).toBe(false)
  })

  it('hides a download link from an earlier vault when a later attempt fails', async () => {
    const { elements, handleEncrypt, handleFilesSelected } = buildHandler()
    pickFiles(elements, handleFilesSelected, [new File(['data'], 'a.txt')])
    elements.passwordInput.value = 'pw'
    encryptBytesMock.mockResolvedValue({
      success: true,
      value: new Uint8Array([1]),
    })

    await handleEncrypt()
    expect(elements.downloadLinkContainer.hidden).toBe(false)
    expect(elements.downloadLink.href).toBe('blob:test')

    // handleEncrypt clears the password on success, so the next click trips the
    // no-password guard. The stale link points at the *previous* vault.
    await handleEncrypt()

    expect(elements.downloadLinkContainer.hidden).toBe(true)
    expect(elements.downloadLink.href).toBe('')
    expect(getRequiredElement('errorMessage').hidden).toBe(false)
  })

  it('disables the button during the operation and re-enables it after', async () => {
    let resolveEncrypt: (v: {
      success: true
      value: Uint8Array
    }) => void = () => {}
    encryptBytesMock.mockReturnValue(
      new Promise((resolve) => {
        resolveEncrypt = resolve
      }),
    )
    const { elements, handleEncrypt, handleFilesSelected } = buildHandler()
    pickFiles(elements, handleFilesSelected, [new File(['data'], 'secret.txt')])
    elements.passwordInput.value = 'pw'

    const pending = handleEncrypt()
    await yieldToPaint()
    expect(elements.encryptButton.disabled).toBe(true)

    resolveEncrypt({ success: true, value: new Uint8Array([1]) })
    await pending
    expect(elements.encryptButton.disabled).toBe(false)
  })
})
