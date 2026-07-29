import { sanitizeSnapshot } from './snapshot'
import { showError } from './utils/dom'

// Returns a fully self-contained copy of this app's HTML.
//
// In the production single-file build the live snapshot is already inlined;
// it is sanitized (extension-injected DOM stripped, see sanitizeSnapshot) and
// returned. Under `npm run dev` the page still references external scripts,
// so we fall back to the dev-only `/__self.html` middleware, which runs the
// production build in-process and returns the inlined result. Vite strips the
// fetch branch from production bundles.
export const getSelfHtml = async (snapshot: string): Promise<string> => {
  if (!import.meta.env.DEV) {
    return sanitizeSnapshot(snapshot)
  }

  const res = await fetch('/__self.html')
  if (!res.ok) {
    throw new Error(`Failed to build self HTML (status ${res.status})`)
  }
  return res.text()
}

export const getSelfHtmlOrShowError = async (
  selfHtml: Promise<string>,
  errorMessage: string,
): Promise<string | null> => {
  try {
    return await selfHtml
  } catch (error) {
    console.error(error)
    showError(errorMessage)
    return null
  }
}
