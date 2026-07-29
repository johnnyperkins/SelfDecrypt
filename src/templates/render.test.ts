// @vitest-environment happy-dom

import { describe, expect, it } from 'vitest'
import { renderTemplate } from './render'

describe('renderTemplate', () => {
  it('splices shared fragments into their placeholders', () => {
    const rendered = renderTemplate(
      '<div><!-- shared:messages --><!-- shared:repoLink --></div>',
    )

    expect(rendered).toContain('id="errorMessage"')
    expect(rendered).toContain('id="statusMessage"')
    expect(rendered).toContain('repo-link')
    expect(rendered).not.toContain('shared:')
  })

  it('throws on an unknown fragment name', () => {
    expect(() => renderTemplate('<!-- shared:nope -->')).toThrow(
      /Unknown template fragment/,
    )
  })

  it('does not resolve Object.prototype members as fragments', () => {
    expect(() => renderTemplate('<!-- shared:toString -->')).toThrow(
      /Unknown template fragment/,
    )
  })

  it('returns a template without placeholders unchanged', () => {
    expect(renderTemplate('<p>plain</p>')).toBe('<p>plain</p>')
  })
})
