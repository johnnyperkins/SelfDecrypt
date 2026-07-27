// @vitest-environment happy-dom

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { EncryptionError, decryptFile } from '../services/encryptionService'
import { mountTemplate } from '../testing/mountTemplate'
import { type ContainerEntry, encodeContainer } from '../utils/container'
import { getDecryptPageElements, getRequiredElement } from '../utils/dom'
import { uint8ArrayToBase64 } from '../utils/encoding'
import type { Payload } from '../utils/payload'
import { createDecryptHandler } from './decryptUiHandler'
import { yieldToPaint } from './withButtonLoading'

// Only decryptFile is stubbed; EncryptionError stays real so failure results
// built here match what the handler receives in production.
vi.mock('../services/encryptionService', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/encryptionService')>()),
  decryptFile: vi.fn(),
}))

const decryptFileMock = vi.mocked(decryptFile)

const decryptDom = `
  <input type="password" id="decryptPassword">
  <button id="decryptButton">Decrypt</button>
  <span id="decryptVaultInfo"></span>
  <p id="errorMessage" class="error" hidden></p>
  <p id="statusMessage" class="status" hidden></p>
  <div id="decryptResults" hidden></div>
`

const textBytes = (text: string): Uint8Array => new TextEncoder().encode(text)

const resolveContainer = (entries: ContainerEntry[]): void => {
  decryptFileMock.mockResolvedValue({
    success: true,
    value: encodeContainer(entries),
  })
}

const buildHandler = (
  payload: Payload = {
    version: 2,
    ciphertext: uint8ArrayToBase64(new Uint8Array([1, 2, 3])),
  },
) => {
  const { decryptPasswordInput, decryptButton, decryptResults } =
    getDecryptPageElements()
  const handler = createDecryptHandler({
    decryptPasswordInput,
    decryptButton,
    decryptResults,
    payload,
  })
  return { decryptPasswordInput, decryptButton, decryptResults, handler }
}

const stubClipboard = (writeText: () => Promise<void>): void => {
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText },
  })
}

describe('createDecryptHandler', () => {
  beforeEach(() => {
    mountTemplate(decryptDom)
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

  it('renders a text entry with a working copy button and no forced download', async () => {
    resolveContainer([{ type: 'text', name: '', data: textBytes('the note') }])
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click')
    const writeTextMock = vi.fn().mockResolvedValue(undefined)
    stubClipboard(writeTextMock)

    const { decryptPasswordInput, decryptResults, handler } = buildHandler()
    decryptPasswordInput.value = 'pw'

    await handler()

    expect(decryptResults.hidden).toBe(false)
    expect(decryptResults.querySelector('pre')?.textContent).toBe('the note')
    expect(clickSpy).not.toHaveBeenCalled()
    expect(decryptPasswordInput.value).toBe('')

    const copyButton = decryptResults.querySelector('button')
    copyButton?.click()
    await yieldToPaint()
    expect(writeTextMock).toHaveBeenCalledWith('the note')
    expect(copyButton?.textContent).toBe('Copied')

    const status = getRequiredElement<HTMLParagraphElement>('statusMessage')
    expect(status.hidden).toBe(false)
    expect(status.textContent).toMatch(/decrypted/i)
  })

  it('falls back gracefully when the clipboard write fails', async () => {
    resolveContainer([{ type: 'text', name: '', data: textBytes('note') }])
    stubClipboard(vi.fn().mockRejectedValue(new Error('denied')))

    const { decryptPasswordInput, decryptResults, handler } = buildHandler()
    decryptPasswordInput.value = 'pw'
    await handler()

    const copyButton = decryptResults.querySelector('button')
    copyButton?.click()
    await yieldToPaint()
    expect(copyButton?.textContent).toMatch(/copy failed/i)
  })

  it('renders a file list with per-file downloads for a multi-file vault', async () => {
    resolveContainer([
      { type: 'file', name: 'a.txt', data: textBytes('aa') },
      { type: 'file', name: 'b.bin', data: new Uint8Array([1, 2, 3, 4]) },
    ])
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click')

    const { decryptPasswordInput, decryptResults, handler } = buildHandler()
    decryptPasswordInput.value = 'pw'

    await handler()

    const items = decryptResults.querySelectorAll('li')
    expect(items).toHaveLength(2)
    expect(items[0].textContent).toContain('a.txt')
    expect(items[0].textContent).toContain('2 B')
    expect(items[1].textContent).toContain('b.bin')
    expect(items[1].textContent).toContain('4 B')

    // Two files: no auto-download until a per-file button is clicked.
    expect(clickSpy).not.toHaveBeenCalled()
    items[1].querySelector('button')?.click()
    expect(clickSpy).toHaveBeenCalledOnce()
  })

  it('auto-downloads when the vault holds exactly one file and no text', async () => {
    resolveContainer([{ type: 'file', name: 'only.txt', data: textBytes('x') }])
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click')

    const { decryptPasswordInput, decryptResults, handler } = buildHandler()
    decryptPasswordInput.value = 'pw'

    await handler()

    expect(clickSpy).toHaveBeenCalledOnce()
    expect(decryptResults.querySelectorAll('li')).toHaveLength(1)

    const status = getRequiredElement<HTMLParagraphElement>('statusMessage')
    expect(status.textContent).toMatch(/download started/i)
  })

  it('renders text and files together for a mixed vault', async () => {
    resolveContainer([
      { type: 'text', name: '', data: textBytes('creds') },
      { type: 'file', name: 'config.json', data: textBytes('{}') },
    ])
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click')

    const { decryptPasswordInput, decryptResults, handler } = buildHandler()
    decryptPasswordInput.value = 'pw'

    await handler()

    expect(decryptResults.querySelector('pre')?.textContent).toBe('creds')
    expect(decryptResults.querySelectorAll('li')).toHaveLength(1)
    // Mixed vault: never auto-download, even with a single file.
    expect(clickSpy).not.toHaveBeenCalled()
  })

  it('shows the corrupt-payload error when the container fails to decode', async () => {
    decryptFileMock.mockResolvedValue({
      success: true,
      value: new Uint8Array([99, 99, 99]),
    })

    const { decryptPasswordInput, decryptButton, decryptResults, handler } =
      buildHandler()
    decryptPasswordInput.value = 'pw'

    await handler()

    const error = getRequiredElement<HTMLParagraphElement>('errorMessage')
    expect(error.hidden).toBe(false)
    expect(error.textContent).toMatch(/incorrect password or corrupted file/i)
    expect(decryptResults.hidden).toBe(true)
    expect(decryptButton.disabled).toBe(false)
  })

  it('shows an error and re-enables the button on decryption failure', async () => {
    decryptFileMock.mockResolvedValue({
      success: false,
      error: EncryptionError.DecryptionFailed,
    })
    const { decryptPasswordInput, decryptButton, handler } = buildHandler()
    decryptPasswordInput.value = 'wrong'

    await handler()

    const error = getRequiredElement<HTMLParagraphElement>('errorMessage')
    expect(error.hidden).toBe(false)
    expect(error.textContent).toMatch(/incorrect password/i)
    expect(decryptButton.disabled).toBe(false)
  })

  it('shows an inline error (not an unhandled rejection) on invalid base64', async () => {
    const { decryptPasswordInput, decryptButton, handler } = buildHandler({
      version: 2,
      ciphertext: 'not valid base64 !!!',
    })
    decryptPasswordInput.value = 'pw'

    await handler()

    const error = getRequiredElement<HTMLParagraphElement>('errorMessage')
    expect(error.hidden).toBe(false)
    expect(error.textContent).toMatch(/incorrect password or corrupted file/i)
    expect(decryptButton.disabled).toBe(false)
    expect(decryptFileMock).not.toHaveBeenCalled()
  })

  it('clears results from an earlier decrypt when a later attempt fails', async () => {
    const { decryptPasswordInput, decryptResults, handler } = buildHandler()
    resolveContainer([{ type: 'text', name: '', data: textBytes('secret') }])
    decryptPasswordInput.value = 'pw'

    await handler()
    expect(decryptResults.hidden).toBe(false)
    expect(decryptResults.textContent).toContain('secret')

    decryptFileMock.mockResolvedValue({
      success: false,
      error: EncryptionError.DecryptionFailed,
    })
    decryptPasswordInput.value = 'wrong'
    await handler()

    // Plaintext left under a fresh error reads as if the attempt succeeded.
    expect(decryptResults.hidden).toBe(true)
    expect(decryptResults.textContent).toBe('')
    expect(getRequiredElement('errorMessage').hidden).toBe(false)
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
    await yieldToPaint()
    expect(decryptButton.disabled).toBe(true)

    resolveDecrypt({
      success: true,
      value: encodeContainer([
        { type: 'text', name: '', data: textBytes('x') },
      ]),
    })
    await pending
    expect(decryptButton.disabled).toBe(false)
  })
})
