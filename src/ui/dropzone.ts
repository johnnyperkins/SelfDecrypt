// Drag-and-drop support for the file input, plus a page-level guard against
// the browser's default response to a stray drop: navigating to the dropped
// file, which replaces the app (and any unsaved note or decrypted contents).
//
// Module-level state, deliberately: boot() re-renders the encrypt UI on every
// mode swap, and document-level listeners must not accumulate one set per
// render. Only one dropzone exists at a time, so the document hooks always
// act on the most recent binding.
let pageGuarded = false
let documentDragHooksBound = false
let clearActiveZone: (() => void) | null = null

const carriesFiles = (event: DragEvent): boolean =>
  event.dataTransfer?.types.includes('Files') ?? false

// Text dragged into a field the user can type in - the note, a password box -
// inserts natively and must keep doing so; the guard only exists to stop
// navigation, not to make drag-to-paste stop working.
const isTextField = (target: EventTarget | null): boolean =>
  target instanceof HTMLTextAreaElement ||
  target instanceof HTMLInputElement ||
  (target instanceof HTMLElement && target.isContentEditable)

export const guardPageDrops = (): void => {
  if (pageGuarded) {
    return
  }
  pageGuarded = true
  for (const type of ['dragover', 'drop'] as const) {
    document.addEventListener(type, (event) => {
      if (carriesFiles(event) || !isTextField(event.target)) {
        event.preventDefault()
      }
    })
  }
}

// A drag can end without a dragleave the zone ever sees - Escape, a drop
// outside the window, an OS-level abort. These document-wide signals reset
// whichever zone is currently bound so the highlight cannot stick.
const ensureDocumentDragHooks = (): void => {
  if (documentDragHooksBound) {
    return
  }
  documentDragHooksBound = true
  document.addEventListener('dragend', () => clearActiveZone?.())
  document.addEventListener('drop', () => clearActiveZone?.())
}

// Turns the file input's container into a drop target. The native input still
// handles click-to-browse (it covers the whole zone, invisible); drops are
// funnelled through the input's own change event so dropped files follow the
// exact path picked files do - accumulation, dedupe, list render.
export const bindDropzone = (
  zone: HTMLElement,
  fileInput: HTMLInputElement,
): void => {
  // dragenter/dragleave fire for every child crossed; counting keeps the
  // highlight from flickering off while the drag is still inside the zone.
  let depth = 0

  const clear = (): void => {
    depth = 0
    zone.classList.remove('drag-over')
  }
  clearActiveZone = clear
  ensureDocumentDragHooks()

  zone.addEventListener('dragenter', (event) => {
    // Only a file drag gets the drop invitation; dragging selected text
    // across the zone should not advertise a drop that does nothing.
    if (!carriesFiles(event)) {
      return
    }
    depth++
    zone.classList.add('drag-over')
  })
  zone.addEventListener('dragleave', () => {
    if (depth > 0) {
      depth--
      if (depth === 0) {
        zone.classList.remove('drag-over')
      }
    }
  })
  zone.addEventListener('dragover', (event) => {
    if (!carriesFiles(event)) {
      return
    }
    // Without this the browser rejects the drop before it happens.
    event.preventDefault()
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = 'copy'
    }
  })
  zone.addEventListener('drop', (event) => {
    event.preventDefault()
    clear()
    const files = event.dataTransfer?.files
    if (files && files.length > 0) {
      fileInput.files = files
      fileInput.dispatchEvent(new Event('change'))
    }
  })
}
