import { describe, expect, it } from 'vitest'
import { sanitizeFilename } from './filename'

describe('sanitizeFilename', () => {
  it('leaves an ordinary name alone', () => {
    expect(sanitizeFilename('holiday photo (1).jpeg')).toBe(
      'holiday photo (1).jpeg',
    )
  })

  it.each([
    ['a bidi override', '3pm\u202egnp.exe', '3pmgnp.exe'],
    ['a NUL', 'report\u0000.pdf', 'report.pdf'],
    ['newlines', 'note\u000a\u000dtxt', 'notetxt'],
    ['bidi isolates', 'a\u2066b\u2069c', 'abc'],
    ['a left-to-right mark', '\u200ereadme', 'readme'],
  ])('strips %s', (_description, input, expected) => {
    expect(sanitizeFilename(input)).toBe(expected)
  })

  it('flattens path separators rather than dropping them', () => {
    // Keeping a marker makes tampering visible instead of silently renaming
    // "etc/passwd" to "passwd".
    expect(sanitizeFilename('../../etc/passwd')).toBe('_.._etc_passwd')
    expect(sanitizeFilename('C:\\Windows\\evil.dll')).toBe(
      'C:_Windows_evil.dll',
    )
  })

  it('unhides names that lead with dots, even behind whitespace', () => {
    expect(sanitizeFilename('.bashrc')).toBe('bashrc')
    expect(sanitizeFilename('  .bashrc')).toBe('bashrc')
  })

  it('falls back when nothing survives', () => {
    expect(sanitizeFilename('\u0000\u202e  ')).toBe('download')
    expect(sanitizeFilename('')).toBe('download')
  })
})
