import { describe, expect, it } from 'vitest'
import { STRENGTH_MESSAGES, assessPassword } from './passwordStrength'

describe('assessPassword', () => {
  it.each([
    ['', 'weak'],
    ['abc', 'weak'],
    ['hunter2', 'weak'],
    ['correct horse', 'fair'],
    ['correct horse battery staple', 'strong'],
  ] as const)('rates %j as %s', (password, level) => {
    expect(assessPassword(password)).toBe(level)
  })

  it('rewards length', () => {
    expect(assessPassword('abcdefgh')).toBe('weak')
    expect(assessPassword('abcdefghabcdefgh')).toBe('fair')
    expect(assessPassword('abcdefghabcdefghabcdefgh')).toBe('strong')
  })

  it('rewards character variety at equal length', () => {
    // Spaces and punctuation must count; passphrases lean on them.
    expect(assessPassword('abcdefghabcd')).toBe('weak')
    expect(assessPassword('aB3$aB3$aB3$')).toBe('fair')
  })
})

describe('STRENGTH_MESSAGES', () => {
  it('tells a weak password why it matters', () => {
    expect(STRENGTH_MESSAGES.weak).toMatch(/offline/i)
  })

  it('never claims a password is safe outright', () => {
    // Length cannot tell a passphrase from a famous quote, so the strong
    // message has to keep its caveat.
    expect(STRENGTH_MESSAGES.strong).toMatch(/guess/i)
  })
})
