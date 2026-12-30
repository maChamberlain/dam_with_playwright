import { useState } from 'react'
import { restore } from './api.ts'

/** Something that was just moved to the trash, and where it was. */
export type Trashed = { id: string; path: string }

export type Message = {
  text: string
  /** What Undo puts back. Without any, there is nothing to undo. */
  items: Trashed[]
  /** What is not as it was after an undo. */
  notes: string[]
  failures: string[]
  busy: boolean
}

const nameOf = ({ path }: Trashed) => path.slice(path.lastIndexOf('/') + 1)

/** The last message about the trash. It stays until it is dismissed or there is another one, as some need more time. */
export function useUndo(onRestored: () => void) {
  const [message, setMessage] = useState<Message>()

  function moved(items: Trashed[]) {
    if (items.length === 0) return
    const what = items.length === 1 ? `"${nameOf(items[0])}"` : `${items.length} items`
    setMessage({ text: `Moved ${what} to the trash`, items, notes: [], failures: [], busy: false })
  }

  async function undo() {
    if (!message) return
    const started = { ...message, busy: true }
    setMessage(started)
    const restored: string[] = []
    const left: Trashed[] = []
    const notes: string[] = []
    const failures: string[] = []
    for (const item of message.items) {
      try {
        const now = await restore(item.id)
        restored.push(now.path)
        if (now.path !== item.path) notes.push(`${item.path} is now ${now.path}, as its name was taken`)
        if (now.left.length > 0) notes.push(`These stayed in the trash, as their names are taken: ${now.left.join(', ')}`)
      } catch (failure) {
        left.push(item)
        failures.push(`${item.path}: ${(failure as Error).message}`)
      }
    }
    const text =
      restored.length === 0
        ? 'Nothing was restored'
        : `Restored ${restored.length === 1 ? restored[0] : `${restored.length} items`}`
    // Something else may have been deleted in the meantime, which is then what can be undone.
    setMessage((current) => (current === started ? { text, items: left, notes, failures, busy: false } : current))
    onRestored()
  }

  return { message, moved, undo, dismiss: () => setMessage(undefined) }
}
