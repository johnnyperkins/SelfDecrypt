// @vitest-environment happy-dom

import { afterEach, describe, expect, it, vi } from 'vitest'
import { getSelfHtml, getSelfHtmlOrShowError } from './selfHtml'

const SNAPSHOT = '<!DOCTYPE html>\n<html><body><h1>App</h1></body></html>'

afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe('getSelfHtml', () => {
  it('sanitizes the inlined snapshot in production without fetching', async () => {
    vi.stubEnv('DEV', false)
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    const marked = `<!DOCTYPE html>
<html data-sd><head data-sd><script data-sd type="module">app()</script><style class="darkreader">html{}</style></head><body data-sd></body></html>`

    const html = await getSelfHtml(marked)
    expect(html).not.toContain('darkreader')
    expect(html).toContain('app()')
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('rejects an unmarked snapshot in production instead of cloning it', async () => {
    vi.stubEnv('DEV', false)
    await expect(getSelfHtml(SNAPSHOT)).rejects.toThrow(/no data-sd markers/i)
  })

  it('fetches /__self.html from the dev middleware in dev', async () => {
    vi.stubEnv('DEV', true)
    const built = '<!DOCTYPE html><html><body>built</body></html>'
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(built, { status: 200 }),
    )
    await expect(getSelfHtml(SNAPSHOT)).resolves.toBe(built)
  })

  it('throws when the dev middleware fails', async () => {
    vi.stubEnv('DEV', true)
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response('boom', { status: 500 }),
    )
    await expect(getSelfHtml(SNAPSHOT)).rejects.toThrow(
      /Failed to build self HTML/,
    )
  })
})

describe('getSelfHtmlOrShowError', () => {
  it('returns the html on success', async () => {
    document.body.innerHTML =
      '<p id="errorMessage" hidden></p><p id="liveAlert"></p>'
    await expect(
      getSelfHtmlOrShowError(Promise.resolve(SNAPSHOT), 'nope'),
    ).resolves.toBe(SNAPSHOT)
  })

  it('shows the message and returns null on failure', async () => {
    document.body.innerHTML =
      '<p id="errorMessage" hidden></p><p id="liveAlert"></p>'
    vi.spyOn(console, 'error').mockImplementation(() => {})
    await expect(
      getSelfHtmlOrShowError(Promise.reject(new Error('boom')), 'no build'),
    ).resolves.toBeNull()
    const error = document.getElementById('errorMessage')
    expect(error?.hidden).toBe(false)
    expect(error?.textContent).toBe('no build')
  })
})
