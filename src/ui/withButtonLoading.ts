import { type ButtonLoadingTexts, setButtonLoading } from '../utils/dom'

export const yieldToPaint = (): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, 0))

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
  // Yield once so the loading text can paint before scrypt blocks the main thread.
  await yieldToPaint()
  try {
    await fn()
  } finally {
    setButtonLoading(button, false, texts)
  }
}
