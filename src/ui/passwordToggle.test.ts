// @vitest-environment happy-dom

import { beforeEach, describe, expect, it } from 'vitest'
import { bindPasswordToggle } from './passwordToggle'

describe('bindPasswordToggle', () => {
  beforeEach(() => {
    document.body.innerHTML = `
      <input type="password" id="pw">
      <button type="button" id="toggle" aria-label="Show passphrase">[show]</button>
    `
  })

  const setup = () => {
    const input = document.getElementById('pw') as HTMLInputElement
    const toggle = document.getElementById('toggle') as HTMLButtonElement
    bindPasswordToggle(input, toggle)
    return { input, toggle }
  }

  it('reveals the password; name and label follow the visible text', () => {
    const { input, toggle } = setup()

    toggle.click()

    expect(input.type).toBe('text')
    expect(toggle.getAttribute('aria-label')).toBe('Hide passphrase')
    expect(toggle.textContent).toBe('[hide]')
  })

  it('hides it again on the second press', () => {
    const { input, toggle } = setup()

    toggle.click()
    toggle.click()

    expect(input.type).toBe('password')
    expect(toggle.getAttribute('aria-label')).toBe('Show passphrase')
    expect(toggle.textContent).toBe('[show]')
  })
})
