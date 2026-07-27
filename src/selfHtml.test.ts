// @vitest-environment happy-dom

import { afterEach, describe, expect, it, vi } from 'vitest'
import { getSelfHtml, getSelfHtmlOrShowError } from './selfHtml'

const SNAPSHOT = '<!DOCTYPE html>\n<html><body><h1>App</h1></body></html>'

afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe('getSelfHtml', () => {
  it('returns the snapshot as-is in production', async () => {
    vi.stubEnv('DEV', false)
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    await expect(getSelfHtml(SNAPSHOT)).resolves.toBe(SNAPSHOT)
    expect(fetchSpy).not.toHaveBeenCalled()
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
