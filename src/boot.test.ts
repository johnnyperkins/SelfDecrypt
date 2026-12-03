// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { boot } from './boot'
import { decryptBytes, encryptBytes } from './services/encryptionService'
import { mountShell } from './testing/mountTemplate'
import { yieldToPaint } from './ui/withButtonLoading'
import type { Payload } from './utils/payload'

vi.mock('./services/encryptionService', () => ({
  decryptBytes: vi.fn(),
  encryptBytes: vi.fn(),
}))

const decryptBytesMock = vi.mocked(decryptBytes)
const encryptBytesMock = vi.mocked(encryptBytes)

// Marked like a real artifact: getSelfHtml sanitizes the snapshot in its
// production branch and rejects one with no data-sd markers.
const SNAPSHOT =
  '<!DOCTYPE html>\n<html data-sd><head data-sd></head><body data-sd><script data-sd type="module">1</script></body></html>'

const payload: Payload = { version: 2, ciphertext: 'AAAA' }

const queryId = <T extends HTMLElement>(id: string): T | null =>
  document.getElementById(id) as T | null

describe('boot', () => {
  beforeEach(() => {
    mountShell()
    vi.restoreAllMocks()
    // restoreAllMocks only unwinds spies; a mockImplementation left on a
    // vi.mock factory fn would leak into later tests.
    decryptBytesMock.mockReset()
    encryptBytesMock.mockReset()
    vi.unstubAllEnvs()
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:test')
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
  })

  // A failing assertion between useFakeTimers() and an inline useRealTimers()
  // would leave every later test running on fake timers.
  afterEach(() => {
    vi.useRealTimers()
  })

  it('renders the decrypt UI with a generic vault label and size when a payload is present', () => {
    boot({ kind: 'present', payload }, SNAPSHOT)

    expect(queryId('decryptButton')).not.toBeNull()
    expect(queryId('encryptButton')).toBeNull()
    // 'AAAA' is 4 base64 chars, approximately 3 bytes.
    expect(queryId('decryptVaultInfo')?.textContent).toBe(
      'Encrypted vault (3 B)',
    )
  })

  it('renders the encrypt UI with no way back to decrypt when there is no payload', () => {
    boot({ kind: 'none' }, SNAPSHOT)

    expect(queryId('encryptButton')).not.toBeNull()
    expect(queryId('decryptButton')).toBeNull()
    expect(queryId<HTMLAnchorElement>('switchToDecrypt')?.hidden).toBe(true)
  })

  it('renders the encrypt UI with a persistent error on a corrupt payload', () => {
    boot({ kind: 'corrupt' }, SNAPSHOT)

    expect(queryId('encryptButton')).not.toBeNull()
    const error = queryId<HTMLParagraphElement>('errorMessage')
    expect(error?.hidden).toBe(false)
    expect(error?.textContent).toMatch(/corrupted/i)
  })

  it('tells the user their tool is stale, not their file broken, on a newer payload', () => {
    boot({ kind: 'unsupported', version: 3 }, SNAPSHOT)

    expect(queryId('encryptButton')).not.toBeNull()
    const error = queryId<HTMLParagraphElement>('errorMessage')
    expect(error?.hidden).toBe(false)
    expect(error?.textContent).toMatch(/v3/)
    expect(error?.textContent).not.toMatch(/corrupt/i)
  })

  it('toggles decrypt -> encrypt -> decrypt, showing the back-link only with a payload', () => {
    boot({ kind: 'present', payload }, SNAPSHOT)

    queryId<HTMLAnchorElement>('switchToEncrypt')!.click()
    expect(queryId('encryptButton')).not.toBeNull()
    const back = queryId<HTMLAnchorElement>('switchToDecrypt')
    expect(back?.hidden).toBe(false)

    back!.click()
    expect(queryId('decryptButton')).not.toBeNull()
    expect(queryId('decryptVaultInfo')?.textContent).toMatch(/encrypted vault/i)
  })

  it('wires the dropzone: a drop on the rendered zone lands in the file list', () => {
    boot({ kind: 'none' }, SNAPSHOT)

    const drop = new Event('drop', { bubbles: true, cancelable: true })
    Object.defineProperty(drop, 'dataTransfer', {
      value: {
        files: [new File(['x'], 'dropped.txt')],
        types: ['Files'],
        dropEffect: '',
      },
    })
    queryId('dropzone')!.dispatchEvent(drop)

    const list = queryId<HTMLUListElement>('selectedFilesList')!
    expect(list.hidden).toBe(false)
    expect(list.textContent).toContain('dropped.txt')
  })

  it("clears a failed attempt's error as the user edits, in both modes", async () => {
    boot({ kind: 'present', payload }, SNAPSHOT)
    const typeInto = (id: string): void => {
      queryId(id)!.dispatchEvent(new Event('input'))
    }

    queryId<HTMLButtonElement>('decryptButton')!.click()
    await vi.waitFor(() => expect(queryId('errorMessage')?.hidden).toBe(false))
    typeInto('decryptPassword')
    expect(queryId('errorMessage')?.hidden).toBe(true)

    queryId<HTMLAnchorElement>('switchToEncrypt')!.click()
    for (const id of ['textInput', 'passwordInput']) {
      queryId<HTMLButtonElement>('encryptButton')!.click()
      await vi.waitFor(() =>
        expect(queryId('errorMessage')?.hidden).toBe(false),
      )
      typeInto(id)
      expect(queryId('errorMessage')?.hidden).toBe(true)
    }
  })

  it('keeps the corrupt-payload error up while the user fills the form', () => {
    boot({ kind: 'corrupt' }, SNAPSHOT)

    queryId('passwordInput')!.dispatchEvent(new Event('input'))

    expect(queryId('errorMessage')?.hidden).toBe(false)
  })

  it('wires the peek toggle to its own field in both modes', () => {
    boot({ kind: 'present', payload }, SNAPSHOT)

    queryId<HTMLButtonElement>('decryptPasswordToggle')!.click()
    expect(queryId<HTMLInputElement>('decryptPassword')!.type).toBe('text')

    queryId<HTMLAnchorElement>('switchToEncrypt')!.click()
    queryId<HTMLButtonElement>('passwordToggle')!.click()
    expect(queryId<HTMLInputElement>('passwordInput')!.type).toBe('text')
  })

  it('ignores Enter on the password field while a run is already in flight', async () => {
    // Each scrypt run costs ~256 MB, so a held Enter key must not stack them.
    decryptBytesMock.mockImplementation(
      () => new Promise(() => {}), // never settles: the first run stays in flight
    )
    boot({ kind: 'present', payload }, SNAPSHOT)

    const button = queryId<HTMLButtonElement>('decryptButton')!
    const input = queryId<HTMLInputElement>('decryptPassword')!
    input.value = 'pw'

    const pressEnter = () =>
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))

    pressEnter()
    await yieldToPaint()
    expect(button.disabled).toBe(true)
    expect(decryptBytesMock).toHaveBeenCalledTimes(1)

    pressEnter()
    pressEnter()
    await yieldToPaint()

    expect(decryptBytesMock).toHaveBeenCalledTimes(1)
  })

  it('ignores auto-repeated Enter, so a held key cannot resubmit the cleared field', () => {
    boot({ kind: 'present', payload }, SNAPSHOT)

    const button = queryId<HTMLButtonElement>('decryptButton')!
    const input = queryId<HTMLInputElement>('decryptPassword')!
    input.value = 'pw'

    input.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', repeat: true }),
    )

    // A submit disables the button synchronously, before any await.
    expect(button.disabled).toBe(false)
  })

  it('offers the empty copy on a payload-free page too - the only offline route on a phone', async () => {
    vi.stubEnv('DEV', false)
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click')

    boot({ kind: 'none' }, SNAPSHOT)

    const downloadAppLink = queryId<HTMLAnchorElement>('downloadAppLink')!
    expect(downloadAppLink.hidden).toBe(false)
    // Nothing is encrypted here, so "empty copy" would have no contrast.
    expect(downloadAppLink.textContent).toBe('Save this tool for offline use')
    downloadAppLink.dispatchEvent(new Event('click'))
    await yieldToPaint()

    expect(clickSpy).toHaveBeenCalled()
  })

  it('names a dropped folder instead of listing it as a file', () => {
    boot({ kind: 'none' }, SNAPSHOT)

    const drop = new Event('drop', { bubbles: true, cancelable: true })
    Object.defineProperty(drop, 'dataTransfer', {
      value: {
        files: [new File([], 'photos')],
        items: [
          {
            kind: 'file',
            webkitGetAsEntry: () => ({ isDirectory: true, name: 'photos' }),
            getAsFile: () => new File([], 'photos'),
          },
        ],
        types: ['Files'],
        dropEffect: '',
      },
    })
    queryId('dropzone')!.dispatchEvent(drop)

    expect(queryId<HTMLUListElement>('selectedFilesList')!.hidden).toBe(true)
    const error = queryId<HTMLParagraphElement>('errorMessage')!
    expect(error.hidden).toBe(false)
    expect(error.textContent).toMatch(/"photos" is a folder/)
  })

  it('downloads an empty copy (payload-free) from a clone', async () => {
    // Force the production branch of getSelfHtml so it returns the snapshot
    // instead of fetching /__self.html from the dev middleware.
    vi.stubEnv('DEV', false)
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click')
    const blobs: Blob[] = []
    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
      blobs.push(blob as Blob)
      return 'blob:test'
    })

    boot({ kind: 'present', payload }, SNAPSHOT)
    queryId<HTMLAnchorElement>('switchToEncrypt')!.click()

    const downloadAppLink = queryId<HTMLAnchorElement>('downloadAppLink')
    expect(downloadAppLink?.hidden).toBe(false)
    expect(downloadAppLink?.textContent).toBe('Save an empty copy of this tool')

    downloadAppLink!.dispatchEvent(new Event('click'))
    await yieldToPaint()

    expect(clickSpy).toHaveBeenCalled()
    const downloaded = await blobs[blobs.length - 1].text()
    // The snapshot passes through sanitizeSnapshot, so compare structure,
    // not the exact string.
    expect(downloaded).toMatch(/<script[^>]*type="module"[^>]*>1<\/script>/)
    expect(downloaded).not.toContain('id="payload"')
  })

  it('releases the vault blob when switching from encrypt back to decrypt', async () => {
    // The swap destroys the download link element; the blob URL behind it - a
    // full clone plus ciphertext - must not stay registered until unload.
    vi.stubEnv('DEV', false)
    encryptBytesMock.mockResolvedValue({
      success: true,
      value: new Uint8Array([1]),
    })
    const revokeSpy = vi
      .spyOn(URL, 'revokeObjectURL')
      .mockImplementation(() => {})

    boot({ kind: 'present', payload }, SNAPSHOT)
    queryId<HTMLAnchorElement>('switchToEncrypt')!.click()

    queryId<HTMLTextAreaElement>('textInput')!.value = 'note'
    queryId<HTMLInputElement>('passwordInput')!.value = 'pw'
    queryId<HTMLButtonElement>('encryptButton')!.click()
    await vi.waitFor(() =>
      expect(queryId('downloadLinkContainer')!.hidden).toBe(false),
    )

    vi.useFakeTimers()
    queryId<HTMLAnchorElement>('switchToDecrypt')!.click()
    expect(queryId('decryptButton')).not.toBeNull()

    vi.runAllTimers()
    expect(revokeSpy).toHaveBeenCalledWith('blob:test')
  })
})
