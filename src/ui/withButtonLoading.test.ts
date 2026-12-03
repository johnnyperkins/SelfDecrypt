// @vitest-environment happy-dom

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getRequiredElement } from '../utils/dom'
import { setButtonLoading, withButtonLoading } from './withButtonLoading'

const texts = { idle: 'Encrypt', loading: 'Encrypting...' }

describe('setButtonLoading', () => {
  it('sets the button text and enables/disables the button', () => {
    document.body.innerHTML = '<button id="encryptButton">Encrypt</button>'
    const button = getRequiredElement<HTMLButtonElement>('encryptButton')

    setButtonLoading(button, true, texts)
    expect(button.textContent).toBe(texts.loading)
    expect(button.disabled).toBe(true)

    setButtonLoading(button, false, texts)
    expect(button.textContent).toBe(texts.idle)
    expect(button.disabled).toBe(false)
  })
})

describe('withButtonLoading', () => {
  beforeEach(() => {
    document.body.innerHTML = `
      <button id="button">Encrypt</button>
      <p id="errorMessage" hidden></p>
      <p id="liveAlert"></p>
    `
    vi.restoreAllMocks()
  })

  const button = () => getRequiredElement<HTMLButtonElement>('button')

  it('ignores triggers while a run is already in flight', async () => {
    let releaseFirstRun = () => {}
    const fn = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          releaseFirstRun = resolve
        }),
    )

    const first = withButtonLoading(button(), texts, fn)
    const second = withButtonLoading(button(), texts, fn)

    // fn only starts after the paint yield; release once it is in flight.
    await vi.waitFor(() => expect(fn).toHaveBeenCalled())
    releaseFirstRun()
    await Promise.all([first, second])

    expect(fn).toHaveBeenCalledTimes(1)
  })

  it('shows an error instead of leaking an unhandled rejection', async () => {
    // The backstop for throws no handler anticipated: the user must never be
    // left with a silently reset button.
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

    await withButtonLoading(button(), texts, () => {
      throw new Error('unanticipated')
    })

    expect(consoleSpy).toHaveBeenCalled()
    const error = getRequiredElement<HTMLParagraphElement>('errorMessage')
    expect(error.hidden).toBe(false)
    expect(error.textContent).toMatch(/something went wrong/i)
    expect(button().disabled).toBe(false)
    expect(button().textContent).toBe(texts.idle)
  })

  it('keeps the backstop error off the page when its button was swapped away', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const detached = button()

    await withButtonLoading(detached, texts, async () => {
      detached.remove()
      throw new Error('unanticipated')
    })

    expect(getRequiredElement('errorMessage').hidden).toBe(true)
  })

  it('re-enables the button after a successful run', async () => {
    await withButtonLoading(button(), texts, async () => {})

    expect(button().disabled).toBe(false)
    expect(button().textContent).toBe(texts.idle)
  })
})
