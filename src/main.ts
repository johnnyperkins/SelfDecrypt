import { boot } from './boot'
import { capturePageState } from './snapshot'
import './style.css'

// Capture the page's own HTML (payload stripped) before boot rewrites the body.
// This snapshot is the template every clone is generated from.
document.addEventListener('DOMContentLoaded', () => {
  const { snapshot, payloadResult } = capturePageState(document)
  boot(payloadResult, snapshot)
})
