// A vault passphrase is long by design, and a typo found by eye costs less
// than a failed scrypt round trip. The accessible name tracks the visible
// [show]/[hide] text (WCAG 2.5.3: a voice-control user saying "click hide"
// must hit a name containing "hide"). "passphrase" rather than "password" is
// deliberate: the field's own label is "Password", and the accessible names
// must not collide.
export const bindPasswordToggle = (
  input: HTMLInputElement,
  toggle: HTMLButtonElement,
): void => {
  toggle.addEventListener('click', () => {
    const reveal = input.type === 'password'
    input.type = reveal ? 'text' : 'password'
    toggle.setAttribute(
      'aria-label',
      reveal ? 'Hide passphrase' : 'Show passphrase',
    )
    toggle.textContent = reveal ? '[hide]' : '[show]'
  })
}
