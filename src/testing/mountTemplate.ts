import indexHtml from '../../index.html?raw'
import { renderTemplate } from '../templates/render'

// Builds the same page shell the app boots into - #app plus the persistent
// live regions - taken from index.html itself rather than restated here, so a
// test can never pass against a shell the real page does not have.
const shellBody = (): string => {
  const shell = new DOMParser().parseFromString(indexHtml, 'text/html')
  for (const script of shell.querySelectorAll('script')) {
    script.remove()
  }
  return shell.body.innerHTML
}

export const mountShell = (): void => {
  document.body.innerHTML = shellBody()
}

// Renders through renderTemplate like boot does, so tests exercise the same
// composed markup - shared fragments included - that the real page shows.
export const mountTemplate = (template: string): void => {
  mountShell()
  const app = document.getElementById('app')
  if (!app) {
    throw new Error('index.html is missing #app')
  }
  app.innerHTML = renderTemplate(template)
}
