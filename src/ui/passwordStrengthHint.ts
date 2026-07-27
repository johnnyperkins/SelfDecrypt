import { getRequiredElement, hideMessage, setMessage } from '../utils/dom'
import { STRENGTH_MESSAGES, assessPassword } from '../utils/passwordStrength'

// Binds the hint to a password field and owns the whole relationship: it finds
// its own element and attaches its own listener, so nothing about rating a
// password leaks into the encrypt handler's shape.
//
// The rating is advice, not a gate. What counts as a good enough password
// depends on where the vault is going - a public link and a USB stick in a
// drawer are not the same risk - so this makes the cost visible at the moment
// of choosing and leaves the call to the person who knows the context.
export const bindPasswordStrengthHint = (
  passwordInput: HTMLInputElement,
): void => {
  const hint = getRequiredElement<HTMLParagraphElement>('passwordStrength')

  passwordInput.addEventListener('input', () => {
    const password = passwordInput.value
    if (password === '') {
      delete hint.dataset.level
      hideMessage(hint)
      return
    }

    const level = assessPassword(password)
    // data-level drives an attr() pseudo-element and three attribute
    // selectors, so re-writing it unchanged on every keystroke would
    // invalidate style for nothing.
    if (hint.dataset.level === level) {
      return
    }
    hint.dataset.level = level
    setMessage(hint, STRENGTH_MESSAGES[level])
  })
}
