// @vitest-environment happy-dom

import { beforeEach, describe, expect, it } from 'vitest'
import { getRequiredElement } from '../utils/dom'
import { bindPasswordStrengthHint } from './passwordStrengthHint'

const setup = () => {
  document.body.innerHTML = `
    <input type="password" id="passwordInput">
    <p id="passwordStrength" class="password-strength" hidden></p>
  `
  const passwordInput = getRequiredElement<HTMLInputElement>('passwordInput')
  bindPasswordStrengthHint(passwordInput)
  return {
    passwordInput,
    hint: getRequiredElement<HTMLParagraphElement>('passwordStrength'),
    type: (value: string) => {
      passwordInput.value = value
      passwordInput.dispatchEvent(new Event('input'))
    },
  }
}

describe('bindPasswordStrengthHint', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  it('stays hidden until something is typed', () => {
    const { hint } = setup()
    expect(hint.hidden).toBe(true)
  })

  it('rates the password as it is typed', () => {
    const { hint, type } = setup()

    type('abc')
    expect(hint.hidden).toBe(false)
    expect(hint.dataset.level).toBe('weak')
    expect(hint.textContent).toMatch(/offline/i)

    type('correct horse battery staple')
    expect(hint.dataset.level).toBe('strong')
  })

  it('resets fully when the field is cleared', () => {
    const { hint, type } = setup()
    type('abc')

    type('')

    // Text cleared too, not just hidden - a stale rating in the DOM is a
    // rating that reappears the next time anything unhides the element.
    expect(hint.hidden).toBe(true)
    expect(hint.textContent).toBe('')
    expect(hint.dataset.level).toBeUndefined()
  })

  it('leaves the DOM alone while the rating is unchanged', () => {
    const { hint, type } = setup()
    type('abc')

    const before = hint.textContent
    type('abcd')

    expect(hint.textContent).toBe(before)
    expect(hint.dataset.level).toBe('weak')
  })

  // The encrypt handler clears the password after a successful encrypt and
  // relies on dispatching 'input' to keep the hint in sync.
  it('follows a programmatic clear that dispatches input', () => {
    const { passwordInput, hint, type } = setup()
    type('abc')

    passwordInput.value = ''
    passwordInput.dispatchEvent(new Event('input'))

    expect(hint.hidden).toBe(true)
  })
})
