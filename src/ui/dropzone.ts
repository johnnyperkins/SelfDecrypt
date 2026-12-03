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

// A dropped folder shows up in `files` as a File like any other, but one the
// browser refuses to read - so it would sit in the list looking fine and only
// fail at encrypt time, with an error about a file having moved. The entry API
// is the one place a drop says what is a directory, and only while the drop
// event is being dispatched, so the split happens here.
const splitDrop = (
  transfer: DataTransfer,
): { files: FileList; folders: string[] } => {
  const folders: string[] = []
  const kept: File[] = []
  // `items` is absent on some synthetic transfers; without it everything in
  // `files` is taken at face value, as before.
  for (const item of Array.from(transfer.items ?? [])) {
    if (item.kind !== 'file') {
      continue
    }
    const entry = item.webkitGetAsEntry?.()
    if (entry?.isDirectory) {
      folders.push(entry.name)
      continue
    }
    const file = item.getAsFile()
    if (file) {
      kept.push(file)
    }
  }
  if (folders.length === 0) {
    return { files: transfer.files, folders }
  }

  // A FileList cannot be filtered in place; a fresh DataTransfer is the only
  // way to build one.
  const filtered = new DataTransfer()
  for (const file of kept) {
    filtered.items.add(file)
  }
  return { files: filtered.files, folders }
}

// Turns the file input's container into a drop target. The native input still
// handles click-to-browse (it covers the whole zone, invisible); drops are
// funnelled through the input's own change event so dropped files follow the
// exact path picked files do - accumulation, dedupe, list render. Folders
// cannot take that path (see splitDrop); their names go to onFoldersRejected.
export const bindDropzone = (
  zone: HTMLElement,
  fileInput: HTMLInputElement,
  onFoldersRejected: (names: string[]) => void = () => {},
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
    if (!event.dataTransfer) {
      return
    }
    const { files, folders } = splitDrop(event.dataTransfer)
    if (files.length > 0) {
      fileInput.files = files
      fileInput.dispatchEvent(new Event('change'))
    }
    // After the change event: adding files counts as a form edit and clears
    // the current error, which must not be this one.
    if (folders.length > 0) {
      onFoldersRejected(folders)
    }
  })
}
