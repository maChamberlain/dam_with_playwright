import { useState } from 'react'
import { restore } from './api.ts'
import { nameOf } from './paths.ts'

/** Something that was just moved to the trash, and where it was. */
export type Trashed = { id: string; path: string }

/** Something that can be put back to this path. Says where it is after that, and what could not come along. */
export type Undoable = { path: string; back: () => Promise<{ path: string; left?: string[] }> }

export type Message = {
  text: string
  /** What Undo puts back. Without any, there is nothing to undo. */
  items: Undoable[]
  /** What Undo has done to them, as in "Restored 2 items". */
  undone: string
  /** What is not as it was asked for. */
  notes: string[]
  failures: string[]
  busy: boolean
}

/** The last message about the trash or a move. MessageBar says when it closes. */
export function useUndo(onUndone: () => void) {
  const [message, setMessage] = useState<Message>()

  function trashed(items: Trashed[]) {
    if (items.length === 0) return
    const what = items.length === 1 ? `"${nameOf(items[0].path)}"` : `${items.length} items`
    setMessage({
      text: `Moved ${what} to the trash`,
      items: items.map(({ id, path }) => ({ path, back: () => restore(id) })),
      undone: 'Restored',
      notes: [],
      failures: [],
      busy: false,
    })
  }

  async function undo() {
    if (!message) return
    const { undone } = message
    const started = { ...message, busy: true }
    setMessage(started)
    const restored: string[] = []
    const remaining: Undoable[] = []
    const notes: string[] = []
    const failures: string[] = []
    for (const item of message.items) {
      try {
        const { path, left = [] } = await item.back()
        restored.push(path)
        if (path !== item.path) notes.push(`${item.path} is now ${path}, as its name was taken`)
        if (left.length > 0) notes.push(`These stayed in the trash, as their names are taken: ${left.join(', ')}`)
      } catch (failure) {
        remaining.push(item)
        failures.push(`${item.path}: ${(failure as Error).message}`)
      }
    }
    const text =
      restored.length === 0
        ? `Nothing was ${undone.toLowerCase()}`
        : `${undone} ${restored.length === 1 ? restored[0] : `${restored.length} items`}`
    // Something else may have been done in the meantime, which is then what can be undone.
    setMessage((current) =>
      current === started ? { text, items: remaining, undone, notes, failures, busy: false } : current,
    )
    onUndone()
  }

  return { message, show: setMessage, trashed, undo, dismiss: () => setMessage(undefined) }
}
