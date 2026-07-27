// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  clearError,
  createDownloadLink,
  getRequiredElement,
  initiateDownload,
  releaseDownloadLink,
  setButtonLoading,
  showError,
} from './dom'

describe('DOM Utils', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    vi.restoreAllMocks()
  })

  // A failing assertion between useFakeTimers() and an inline useRealTimers()
  // would leave every later test running on fake timers.
  afterEach(() => {
    vi.useRealTimers()
  })

  describe('initiateDownload', () => {
    it('creates and triggers a download link', async () => {
      const urlCreateSpy = vi
        .spyOn(URL, 'createObjectURL')
        .mockReturnValue('blob:test-url')
      const urlRevokeSpy = vi.spyOn(URL, 'revokeObjectURL')
      const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click')
      const data = new Uint8Array([3, 6, 9])
      const filename = 'test.txt'

      vi.useFakeTimers()

      initiateDownload(data, filename)

      const blobArg = urlCreateSpy.mock.calls[0][0] as Blob
      const blobBuffer = await blobArg.arrayBuffer()
      const blobData = new Uint8Array(blobBuffer)
      expect(blobData).toEqual(data)
      expect(clickSpy).toHaveBeenCalled()

      // Cleanup is deferred so mobile browsers can start the download first.
      expect(document.body.children.length).toBe(1)
      expect(urlRevokeSpy).not.toHaveBeenCalled()

      vi.runAllTimers()

      expect(urlRevokeSpy).toHaveBeenCalledWith('blob:test-url')
      expect(document.body.children.length).toBe(0)
    })
  })

  describe('createDownloadLink', () => {
    it('creates a download link and displays the container', () => {
      const fileContent = 'Neat content'
      const fileName = 'to_download.html'
      const downloadLink = document.createElement('a') as HTMLAnchorElement
      const downloadLinkContainer = document.createElement('div')
      downloadLinkContainer.hidden = true
      const createObjectURLMock = vi
        .spyOn(URL, 'createObjectURL')
        .mockImplementation(() => 'mocked-url')

      createDownloadLink(
        fileContent,
        fileName,
        downloadLink,
        downloadLinkContainer,
      )

      expect(downloadLink.href.includes('mocked-url')).toBe(true)
      expect(downloadLink.download).toBe(fileName)
      expect(downloadLinkContainer.hidden).toBe(false)

      createObjectURLMock.mockRestore()
    })

    it('revokes the superseded blob URL when a second artifact replaces it', () => {
      const downloadLink = document.createElement('a')
      const downloadLinkContainer = document.createElement('div')
      vi.spyOn(URL, 'createObjectURL')
        .mockReturnValueOnce('blob:first')
        .mockReturnValueOnce('blob:second')
      const revokeSpy = vi.spyOn(URL, 'revokeObjectURL')

      vi.useFakeTimers()

      createDownloadLink('one', 'a.html', downloadLink, downloadLinkContainer)
      createDownloadLink('two', 'b.html', downloadLink, downloadLinkContainer)

      // Deferred so a download already started from the old URL still lands.
      expect(revokeSpy).not.toHaveBeenCalled()
      vi.runAllTimers()

      expect(revokeSpy).toHaveBeenCalledExactlyOnceWith('blob:first')
      expect(downloadLink.href).toBe('blob:second')
    })
  })

  describe('releaseDownloadLink', () => {
    it('detaches the artifact and revokes its URL after the delay', () => {
      const downloadLink = document.createElement('a')
      vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:artifact')
      const revokeSpy = vi.spyOn(URL, 'revokeObjectURL')
      createDownloadLink(
        'x',
        'x.html',
        downloadLink,
        document.createElement('div'),
      )

      vi.useFakeTimers()
      releaseDownloadLink(downloadLink)

      expect(downloadLink.href).toBe('')
      vi.runAllTimers()
      expect(revokeSpy).toHaveBeenCalledExactlyOnceWith('blob:artifact')
    })

    it('ignores a link that holds no artifact', () => {
      const revokeSpy = vi.spyOn(URL, 'revokeObjectURL')

      vi.useFakeTimers()
      releaseDownloadLink(document.createElement('a'))
      vi.runAllTimers()

      expect(revokeSpy).not.toHaveBeenCalled()
    })
  })

  describe('getRequiredElement', () => {
    it('returns the element when present', () => {
      document.body.innerHTML = '<button id="myButton"></button>'
      const button = getRequiredElement<HTMLButtonElement>('myButton')
      expect(button).toBeInstanceOf(HTMLButtonElement)
    })

    it('throws a clear error when the element is missing', () => {
      expect(() => getRequiredElement('nope')).toThrow('Missing element #nope')
    })
  })

  describe('setButtonLoading', () => {
    const texts = { idle: 'Encrypt File', loading: 'Encrypting...' }

    it('sets the button text and enables/disables the button', () => {
      document.body.innerHTML =
        '<button id="encryptButton">Encrypt File</button>'
      const button = getRequiredElement<HTMLButtonElement>('encryptButton')

      setButtonLoading(button, true, texts)
      expect(button.textContent).toBe(texts.loading)
      expect(button.disabled).toBe(true)

      setButtonLoading(button, false, texts)
      expect(button.textContent).toBe(texts.idle)
      expect(button.disabled).toBe(false)
    })
  })

  describe('showError / clearError', () => {
    beforeEach(() => {
      document.body.innerHTML =
        '<p id="errorMessage" hidden></p><p id="liveAlert"></p>'
    })

    it('shows a message and reveals the element', () => {
      showError('Something went wrong')
      const errorMessage =
        getRequiredElement<HTMLParagraphElement>('errorMessage')
      expect(errorMessage.textContent).toBe('Something went wrong')
      expect(errorMessage.hidden).toBe(false)
    })

    it('mirrors the message into the persistent live region', () => {
      // The visible paragraph is inside a template that gets replaced on every
      // mode swap, so it can never be the thing a screen reader watches.
      showError('Something went wrong')
      expect(getRequiredElement('liveAlert').textContent).toBe(
        'Something went wrong',
      )

      clearError()
      expect(getRequiredElement('liveAlert').textContent).toBe('')
    })

    it('clears the message and hides the element', () => {
      showError('Something went wrong')
      clearError()
      const errorMessage =
        getRequiredElement<HTMLParagraphElement>('errorMessage')
      expect(errorMessage.textContent).toBe('')
      expect(errorMessage.hidden).toBe(true)
    })
  })
})
