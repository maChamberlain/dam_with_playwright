import { useEffect, useEffectEvent, useRef, useState, type DragEvent } from 'react'
import { moveAsset, moveFolder } from './api.ts'
import { isInside, nameOf, parentOf } from './paths.ts'
import type { Item } from './selection.ts'
import type { Message, Undoable } from './undo.ts'

/** Marks a drag as one of ours, and not of files from the computer. */
export const DRAG_TYPE = 'application/x-dam-items'

/** How long something is held over a folder before that shows what is in it. */
const LINGER_MS = 700

type Options = {
  /** What is ticked. It goes along when one of it is dragged. */
  selected: Item[]
  onDrop: (items: Item[], folder: string) => void
  onLinger: (folder: string) => void
}

/** What makes something a thing to drag, or a folder to drop it on. */
export type Dragging = ReturnType<typeof useDragging>

/** Drags files and folders within the page, with the drag and drop of the browser. */
export function useDragging({ selected, onDrop, onLinger }: Options) {
  const [items, setItems] = useState<Item[]>([])
  const [over, setOver] = useState<{ folder: string; accepts: boolean }>()
  const linger = useEffectEvent(onLinger)
  const held = over?.folder

  useEffect(() => {
    if (held === undefined) return
    const timer = setTimeout(() => linger(held), LINGER_MS)
    return () => clearTimeout(timer)
  }, [held])

  function end() {
    setItems([])
    setOver(undefined)
  }

  const isOurs = (event: DragEvent) => items.length > 0 && event.dataTransfer.types.includes(DRAG_TYPE)

  /** For what can be dragged, if it may be moved. */
  const source = (item: Item, movable: boolean) => ({
    draggable: movable,
    onDragStart: (event: DragEvent) => {
      const dragged = selected.some(({ path }) => path === item.path) ? selected : [item]
      event.dataTransfer.setData(DRAG_TYPE, '')
      event.dataTransfer.effectAllowed = 'move'
      if (dragged.length > 1) showCount(event, dragged.length)
      setItems(dragged)
    },
    onDragEnd: end,
  })

  /** For a folder, if anything may be added to it. */
  const target = (folder: string, allowed: boolean) => {
    const accepts = allowed && canTake(folder, items)
    return {
      'data-over': (over?.folder === folder && over.accepts) || undefined,
      onDragOver: (event: DragEvent) => {
        if (!isOurs(event)) return
        if (over?.folder !== folder) setOver({ folder, accepts })
        if (!accepts) return
        event.preventDefault()
        event.dataTransfer.dropEffect = 'move'
      },
      onDragLeave: (event: DragEvent) => {
        if (event.currentTarget.contains(event.relatedTarget as Node | null)) return
        setOver((current) => (current?.folder === folder ? undefined : current))
      },
      onDrop: (event: DragEvent) => {
        if (!isOurs(event) || !accepts) return
        event.preventDefault()
        end()
        onDrop(items, folder)
      },
    }
  }

  return { source, target }
}

/** Not where all of it is already, and nothing goes into itself. */
const canTake = (folder: string, items: Item[]) =>
  items.some(({ path }) => parentOf(path) !== folder) &&
  !items.some(({ kind, path }) => kind === 'folder' && (path === folder || isInside(folder, path)))

/** Shows how many are dragged, as the browser shows only the one under the mouse. */
function showCount(event: DragEvent, count: number) {
  const badge = document.createElement('div')
  badge.className = 'dragged'
  badge.textContent = `${count} items`
  document.body.append(badge)
  event.dataTransfer.setDragImage(badge, -12, -12)
  // The browser has taken its picture by then.
  setTimeout(() => badge.remove())
}

type Moving = {
  show: (message: Message) => void
  /** Something is now at another path. */
  onMoved: (from: string, to: string) => void
  onDone: () => void
}

/** Moves things to a folder one by one, so that one failure does not stop the rest. Undo moves them back. */
export function useMoves({ show, onMoved, onDone }: Moving) {
  const busy = useRef(false)

  async function move({ kind, path }: Pick<Item, 'kind' | 'path'>, to: string) {
    const destination = { folder: parentOf(to), name: nameOf(to) }
    const moved = await (kind === 'folder' ? moveFolder : moveAsset)(path, destination)
    onMoved(path, moved.path)
    return moved.path
  }

  return async function moveTo(items: Item[], folder: string) {
    if (busy.current) return
    busy.current = true
    const inFolders = (path: string) => items.some((item) => item.kind === 'folder' && isInside(path, item.path))
    // What is in a folder that goes too goes with it.
    const going = items.filter(({ path }) => parentOf(path) !== folder && !inFolders(path))
    const sorted = [...going.filter(({ kind }) => kind === 'folder'), ...going.filter(({ kind }) => kind === 'file')]
    const place = folder === '/' ? 'All assets' : folder
    const say = (text: string, rest: Partial<Message> = {}) =>
      show({ text, items: [], undone: 'Moved back', notes: [], failures: [], busy: false, ...rest })
    const naming = (which: Item[]) => (which.length === 1 ? `"${which[0].name}"` : `${which.length} items`)
    say(`Moving ${naming(sorted)} to ${place}…`, { busy: true })

    const moved: Item[] = []
    const back: Undoable[] = []
    const notes: string[] = []
    const failures: string[] = []
    for (const item of sorted) {
      try {
        const wanted = `${folder === '/' ? '' : folder}/${item.name}`
        const path = await move(item, wanted)
        moved.push(item)
        back.push({ path: item.path, back: async () => ({ path: await move({ ...item, path }, item.path) }) })
        if (path !== wanted) notes.push(`${item.name} is now ${path}, as its name was taken`)
      } catch (failure) {
        failures.push(`${item.path}: ${(failure as Error).message}`)
      }
    }
    say(moved.length === 0 ? 'Nothing was moved' : `Moved ${naming(moved)} to ${place}`, { items: back, notes, failures })
    busy.current = false
    onDone()
  }
}
