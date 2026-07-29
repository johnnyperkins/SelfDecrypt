import messages from './messages.html?raw'
import repoLink from './repoLink.html?raw'

// Fragments both templates share, kept in one file each so they cannot drift.
// Templates reference them with `<!-- shared:name -->` placeholders - valid
// HTML, so a template still parses standalone. A Map rather than a plain
// object so names like 'toString' cannot resolve through Object.prototype.
const fragments = new Map([
  ['messages', messages],
  ['repoLink', repoLink],
])

export const renderTemplate = (template: string): string => {
  const rendered = template.replace(
    /<!-- shared:([a-zA-Z]+) -->/g,
    (match, name) => fragments.get(name) ?? match,
  )
  // String.replace misses silently; an unknown fragment name must not.
  const leftover = rendered.match(/<!-- shared:[a-zA-Z]+ -->/)
  if (leftover) {
    throw new Error(`Unknown template fragment: ${leftover[0]}`)
  }
  return rendered
}
