import { type ButtonLoadingTexts, setButtonLoading } from '../utils/dom'

export const yieldToPaint = (): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, 0))

export const withButtonLoading = async (
  button: HTMLButtonElement,
  texts: ButtonLoadingTexts,
  fn: () => Promise<void>,
): Promise<void> => {
  setButtonLoading(button, true, texts)
  // Yield once so the loading text can paint before scrypt blocks the main thread.
  await yieldToPaint()
  try {
    await fn()
  } finally {
    setButtonLoading(button, false, texts)
  }
}
