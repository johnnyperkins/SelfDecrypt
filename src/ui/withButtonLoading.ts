import { showError } from '../utils/dom'

export type ButtonLoadingTexts = { idle: string; loading: string }

export const setButtonLoading = (
  button: HTMLButtonElement,
  loading: boolean,
  texts: ButtonLoadingTexts,
): void => {
  button.textContent = loading ? texts.loading : texts.idle
  button.disabled = loading
}

// A bare setTimeout(0) fires before the next frame boundary, so the loading
// text would usually never paint before scrypt freezes the main thread.
// requestAnimationFrame runs just before the paint that includes the text
// change; the nested timeout resumes just after it.
export const yieldToPaint = (): Promise<void> =>
  new Promise((resolve) => {
    // rAF is suspended entirely in hidden documents; without the fallback a
    // click made just before backgrounding the tab would stall the whole
    // operation until refocus. On a visible page rAF wins within a frame.
    const fallback = setTimeout(resolve, 250)
    requestAnimationFrame(() => {
      clearTimeout(fallback)
      setTimeout(resolve, 0)
    })
  })

// Owns the in-flight state for a button-driven action. The guard lives here
// rather than at each trigger because a scrypt run costs ~256 MB: any entry
// point that reaches a busy handler - a held Enter key, a future form submit -
// would otherwise stack a second run on top of the first.
export const withButtonLoading = async (
  button: HTMLButtonElement,
  texts: ButtonLoadingTexts,
  fn: () => Promise<void>,
): Promise<void> => {
  if (button.disabled) {
    return
  }
  setButtonLoading(button, true, texts)
  await yieldToPaint()
  try {
    await fn()
  } catch (error) {
    // Backstop for whatever the handler did not anticipate. The alternative
    // is an unhandled rejection: the button resets and the user is left
    // staring at a form that silently did nothing.
    console.error(error)
    // A detached button means its UI was swapped away mid-run; the message
    // would land on whichever form replaced it.
    if (button.isConnected) {
      showError('Something went wrong. See console for details')
    }
  } finally {
    setButtonLoading(button, false, texts)
  }
}
