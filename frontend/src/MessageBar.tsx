import { useEffect, useEffectEvent, useRef, useState } from 'react'
import type { Message } from './undo.ts'

type Props = { message: Message; onUndo: () => void; onDismiss: () => void }

const SHOWN_FOR = 5000

/**
 * Says at the bottom of the window what was just done, and offers to undo it. A click anywhere closes it, and so
 * does time, unless something went wrong or someone is about to use it.
 */
function MessageBar({ message, onUndo, onDismiss }: Props) {
  const { text, items, notes, failures, busy } = message
  const bar = useRef<HTMLDivElement>(null)
  const [pointed, setPointed] = useState(false)
  const [focused, setFocused] = useState(false)
  const stays = busy || pointed || focused || notes.length > 0 || failures.length > 0
  // The latest one, so that a new function does not start the time again.
  const dismiss = useEffectEvent(onDismiss)

  useEffect(() => {
    // What was pressed is often gone. Without this, the keyboard would start again at the top of the page.
    if (document.activeElement === null || document.activeElement === document.body) bar.current?.focus()
  }, [message])

  useEffect(() => {
    if (stays) return
    const timer = setTimeout(() => dismiss(), SHOWN_FOR)
    return () => clearTimeout(timer)
  }, [message, stays])

  useEffect(() => {
    if (busy) return
    const close = ({ target }: MouseEvent) => {
      // Its own buttons do what they say.
      if (!(target instanceof Element && bar.current?.contains(target) && target.closest('button'))) dismiss()
    }
    // On the way down, as what is clicked may keep the click to itself.
    document.addEventListener('click', close, true)
    return () => document.removeEventListener('click', close, true)
  }, [busy])

  return (
    <div
      role="group"
      aria-label="Message"
      className="message"
      ref={bar}
      tabIndex={-1}
      onPointerEnter={() => setPointed(true)}
      onPointerLeave={() => setPointed(false)}
      // It gets the focus by itself, which says nothing. On one of its buttons, someone is using it.
      onFocus={({ target }) => setFocused(target !== bar.current)}
      onBlur={() => setFocused(false)}
    >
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
