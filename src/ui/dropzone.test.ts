// @vitest-environment happy-dom

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { bindDropzone, guardPageDrops } from './dropzone'

const setup = () => {
  document.body.innerHTML = `
    <div id="zone"><input type="file" id="fileInput" multiple></div>
    <textarea id="note"></textarea>
  `
  const zone = document.getElementById('zone') as HTMLElement
  const fileInput = document.getElementById('fileInput') as HTMLInputElement
  const onFoldersRejected = vi.fn()
  bindDropzone(zone, fileInput, onFoldersRejected)
  return { zone, fileInput, onFoldersRejected }
}

// What a drop exposes per dragged thing: the entry API is the only part that
// tells a folder from a file.
const dropItem = (file: File, isDirectory = false) => ({
  kind: 'file',
  webkitGetAsEntry: () => ({ isDirectory, name: file.name }),
  getAsFile: () => file,
})

// A stub rather than a real DataTransfer: the handlers only touch `.files`,
// `.items`, `.types`, and `.dropEffect`, and a real one cannot be made to
// carry a directory. A drag carrying files advertises the 'Files' type even
// before drop exposes the files.
const dragEvent = (
  type: string,
  {
    files = [],
    items,
    kinds,
  }: {
    files?: File[]
    items?: ReturnType<typeof dropItem>[]
    kinds?: string[]
  } = {},
): Event => {
  const event = new Event(type, { bubbles: true, cancelable: true })
  Object.defineProperty(event, 'dataTransfer', {
    value: { files, items, types: kinds ?? ['Files'], dropEffect: '' },
  })
  return event
}

describe('bindDropzone', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  it('funnels dropped files into the input and fires change', () => {
    const { zone, fileInput } = setup()
    const changed = vi.fn()
    fileInput.addEventListener('change', changed)

    const file = new File(['data'], 'dropped.txt')
    zone.dispatchEvent(dragEvent('drop', { files: [file] }))

    expect(Array.from(fileInput.files ?? [])).toEqual([file])
    expect(changed).toHaveBeenCalledTimes(1)
  })

  it('ignores drops that carry no files', () => {
    const { zone, fileInput } = setup()
    const changed = vi.fn()
    fileInput.addEventListener('change', changed)

    zone.dispatchEvent(dragEvent('drop', { kinds: ['text/plain'] }))

    expect(changed).not.toHaveBeenCalled()
    expect(fileInput.files?.length ?? 0).toBe(0)
  })

  it('reports a dropped folder instead of passing it off as a file', () => {
    const { zone, fileInput, onFoldersRejected } = setup()
    const changed = vi.fn()
    fileInput.addEventListener('change', changed)

    const folder = new File([], 'photos')
    zone.dispatchEvent(
      dragEvent('drop', { files: [folder], items: [dropItem(folder, true)] }),
    )

    expect(onFoldersRejected).toHaveBeenCalledWith(['photos'])
    expect(changed).not.toHaveBeenCalled()
    expect(fileInput.files?.length ?? 0).toBe(0)
  })

  it('keeps the files from a drop that also carried a folder', () => {
    const { zone, fileInput, onFoldersRejected } = setup()
    const order: string[] = []
    fileInput.addEventListener('change', () => order.push('change'))
    onFoldersRejected.mockImplementation(() => order.push('rejected'))

    const folder = new File([], 'photos')
    const file = new File(['data'], 'notes.txt')
    zone.dispatchEvent(
      dragEvent('drop', {
        files: [folder, file],
        items: [dropItem(folder, true), dropItem(file)],
      }),
    )

    expect(Array.from(fileInput.files ?? [])).toEqual([file])
    expect(onFoldersRejected).toHaveBeenCalledWith(['photos'])
    // The file add clears the form's current error; the folder error has to
    // come after it to survive.
    expect(order).toEqual(['change', 'rejected'])
  })

  it('passes a drop with no folders through untouched', () => {
    const { zone, fileInput, onFoldersRejected } = setup()
    const file = new File(['data'], 'notes.txt')

    zone.dispatchEvent(
      dragEvent('drop', { files: [file], items: [dropItem(file)] }),
    )

    expect(Array.from(fileInput.files ?? [])).toEqual([file])
    expect(onFoldersRejected).not.toHaveBeenCalled()
  })

  it('highlights while a file drag is over the zone, across child crossings', () => {
    const { zone } = setup()

    zone.dispatchEvent(dragEvent('dragenter'))
    zone.dispatchEvent(dragEvent('dragenter')) // entered a child
    expect(zone.classList.contains('drag-over')).toBe(true)

    zone.dispatchEvent(dragEvent('dragleave')) // left the child
    expect(zone.classList.contains('drag-over')).toBe(true)

    zone.dispatchEvent(dragEvent('dragleave'))
    expect(zone.classList.contains('drag-over')).toBe(false)
  })

  it('does not light up for a text drag - nothing would drop', () => {
    const { zone } = setup()

    zone.dispatchEvent(dragEvent('dragenter', { kinds: ['text/plain'] }))

    expect(zone.classList.contains('drag-over')).toBe(false)
  })

  it('clears the highlight on drop', () => {
    const { zone } = setup()

    zone.dispatchEvent(dragEvent('dragenter'))
    zone.dispatchEvent(dragEvent('drop', { files: [new File(['x'], 'x.txt')] }))

    expect(zone.classList.contains('drag-over')).toBe(false)
  })

  it('clears a stuck highlight when the drag ends without a dragleave', () => {
    // Escape, a drop outside the window, an OS abort: the zone never hears a
    // matching dragleave, so the document-level dragend must reset it.
    const { zone } = setup()

    zone.dispatchEvent(dragEvent('dragenter'))
    expect(zone.classList.contains('drag-over')).toBe(true)

    document.dispatchEvent(new Event('dragend'))
    expect(zone.classList.contains('drag-over')).toBe(false)
  })

  it('clears the highlight when the drop lands outside the zone', () => {
    const { zone } = setup()

    zone.dispatchEvent(dragEvent('dragenter'))
    document.body.dispatchEvent(dragEvent('drop', { kinds: ['Files'] }))

    expect(zone.classList.contains('drag-over')).toBe(false)
  })

  it('accepts the drag so the browser allows the drop', () => {
    const { zone } = setup()

    const over = dragEvent('dragover')
    zone.dispatchEvent(over)

    expect(over.defaultPrevented).toBe(true)
  })
})

describe('guardPageDrops', () => {
  beforeEach(() => {
    document.body.innerHTML =
      '<textarea id="note"></textarea><div id="d"></div>'
  })

  it('cancels stray file drags and drops at the document level', () => {
    guardPageDrops()

    for (const type of ['dragover', 'drop']) {
      const event = dragEvent(type)
      document.getElementById('d')?.dispatchEvent(event)
      expect(event.defaultPrevented).toBe(true)
    }
  })

  it('is idempotent: calling again adds no second set of listeners', () => {
    guardPageDrops() // whether or not this was the first call, we are now guarded
    const addListener = vi.spyOn(document, 'addEventListener')

    guardPageDrops()

    expect(
      addListener.mock.calls.filter(([type]) =>
        ['dragover', 'drop'].includes(type),
      ),
    ).toHaveLength(0)
    addListener.mockRestore()
  })

  it('leaves text drops into a text field alone - drag-to-paste must work', () => {
    guardPageDrops()

    const event = dragEvent('drop', { kinds: ['text/plain'] })
    document.getElementById('note')?.dispatchEvent(event)

    expect(event.defaultPrevented).toBe(false)
  })

  it('still cancels file drops on a text field - those would navigate', () => {
    guardPageDrops()

    const event = dragEvent('drop', { files: [new File(['x'], 'x.txt')] })
    document.getElementById('note')?.dispatchEvent(event)

    expect(event.defaultPrevented).toBe(true)
  })
})
