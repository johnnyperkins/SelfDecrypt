import { describe, expect, it } from 'vitest'
import { escapeFilenameForJs, escapeHtml } from './escape'

describe('escapeHtml', () => {
  it('escapes apostrophes', () => {
    expect(escapeHtml("it's mine")).toBe('it&#39;s mine')
  })

  it('escapes angle brackets and ampersands', () => {
    expect(escapeHtml('<a> & <b>')).toBe('&lt;a&gt; &amp; &lt;b&gt;')
  })

  it('escapes double quotes', () => {
    expect(escapeHtml('say "hi"')).toBe('say &quot;hi&quot;')
  })

  it('escapes ampersand before other entities', () => {
    expect(escapeHtml('&lt;')).toBe('&amp;lt;')
  })
})

describe('escapeFilenameForJs', () => {
  it('wraps the value in a valid double-quoted literal', () => {
    expect(escapeFilenameForJs('plain.txt')).toBe('"plain.txt"')
  })

  it('preserves apostrophes without breaking the literal', () => {
    const literal = escapeFilenameForJs("it's.txt")
    expect(literal).toBe('"it\'s.txt"')
    expect(JSON.parse(literal)).toBe("it's.txt")
  })

  it('escapes < so a filename cannot close the script tag', () => {
    const literal = escapeFilenameForJs('evil</script>.txt')
    expect(literal.includes('<')).toBe(false)
    expect(literal).toBe('"evil\\u003c/script>.txt"')
    expect(JSON.parse(literal)).toBe('evil</script>.txt')
  })

  it('round-trips angle brackets', () => {
    const literal = escapeFilenameForJs('<tag>.txt')
    expect(literal.includes('<')).toBe(false)
    expect(JSON.parse(literal)).toBe('<tag>.txt')
  })

  it('round-trips a unicode filename', () => {
    const name = 'café•Ø.txt'
    expect(JSON.parse(escapeFilenameForJs(name))).toBe(name)
  })
})
