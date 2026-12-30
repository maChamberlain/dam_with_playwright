import { useEffect, useRef } from 'react'
import type { Message } from './undo.ts'

type Props = { message: Message; onUndo: () => void; onDismiss: () => void }

/** Says at the bottom of the window what was just done, and offers to undo it. */
function MessageBar({ message, onUndo, onDismiss }: Props) {
  const { text, items, notes, failures, busy } = message
  const bar = useRef<HTMLDivElement>(null)

  useEffect(() => {
    // What was pressed is often gone. Without this, the keyboard would start again at the top of the page.
    if (document.activeElement === null || document.activeElement === document.body) bar.current?.focus()
  }, [message])

  return (
    <div role="group" aria-label="Message" className="message" ref={bar} tabIndex={-1}>
      <div className="said">
        <p role="status">{text}</p>
        {notes.map((note) => (
          <p key={note}>{note}</p>
        ))}
        {failures.length > 0 && (
          <div role="alert">
            {failures.map((failure) => (
              <p key={failure}>{failure}</p>
            ))}
          </div>
        )}
      </div>
      {items.length > 0 && (
        <button type="button" disabled={busy} onClick={onUndo}>
          Undo
        </button>
      )}
      <button type="button" aria-label="Dismiss message" disabled={busy} onClick={onDismiss}>
        Dismiss
      </button>
    </div>
  )
}

export default MessageBar
