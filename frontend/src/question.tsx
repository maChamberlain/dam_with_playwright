import { useEffect, useId, useState } from 'react'
import { Dialog, Heading, Modal, ModalOverlay } from 'react-aria-components'
import { SESSION_ENDED } from './api.ts'

export type Question = {
  title: string
  /** What follows from it. */
  more?: string
  /** What it is about, if that is too much for the title. */
  items?: string[]
  /** On the button that does it. */
  yes: string
  /** On the button that does nothing, if Cancel would be unclear. */
  no?: string
  /** It takes something away. */
  danger?: boolean
}

/** Asks something over the page, as window.confirm does. Put the element on the page, and wait for the answer. */
export function useQuestion() {
  const [asked, setAsked] = useState<{ question: Question; answer: (yes: boolean) => void }>()

  const ask = (question: Question) =>
    new Promise<boolean>((resolve) => {
      setAsked({
        question,
        answer: (yes) => {
          setAsked(undefined)
          resolve(yes)
        },
      })
    })

  return [ask, asked && <Asked question={asked.question} onAnswer={asked.answer} />] as const
}

function Asked({ question, onAnswer }: { question: Question; onAnswer: (yes: boolean) => void }) {
  const { title, more, items, yes, no = 'Cancel', danger } = question
  const details = useId()

  useEffect(() => {
    // It would cover the form to sign in again.
    const end = () => onAnswer(false)
    window.addEventListener(SESSION_ENDED, end)
    return () => window.removeEventListener(SESSION_ENDED, end)
  }, [onAnswer])

  return (
    <ModalOverlay
      className="overlay"
      isOpen
      onOpenChange={(open) => {
        if (!open) onAnswer(false)
      }}
    >
      <Modal className="modal">
        <Dialog role="alertdialog" aria-describedby={more || items ? details : undefined}>
          <Heading slot="title">{title}</Heading>
          {(more || items) && (
            <div id={details}>
              {more && <p>{more}</p>}
              {items && (
                <ul>
                  {items.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
          <div className="answers">
            {/* It starts here, so that a press of Enter too many does no harm. */}
            <button type="button" autoFocus onClick={() => onAnswer(false)}>
              {no}
            </button>
            <button type="button" className={danger ? 'main danger' : 'main'} onClick={() => onAnswer(true)}>
              {yes}
            </button>
          </div>
        </Dialog>
      </Modal>
    </ModalOverlay>
  )
}
