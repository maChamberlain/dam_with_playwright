import { useEffect, useState, type ReactNode } from 'react'
import { Button, Dialog, DialogTrigger, Heading, Modal, ModalOverlay } from 'react-aria-components'
import { SESSION_ENDED } from './api.ts'

/** What a form needs to know when it is in a dialog. */
export type InDialog = {
  /** Goes beside the button that sends the form. */
  cancel: ReactNode
  /** Closes the dialog, once the form is done. */
  close: () => void
  /** Says whether it is sending. Until then the dialog stays, so that a failure is not missed. */
  onBusy: (busy: boolean) => void
}

type Props = {
  /** On the button that opens it, and above the form. */
  label: string
  onOpen?: () => void
  children: (dialog: InDialog) => ReactNode
}

/** A button that opens a form over the page. What was typed is gone once it is closed. */
function FormDialog({ label, onOpen, children }: Props) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const close = () => setOpen(false)

  useEffect(() => {
    // It would cover the form to sign in again.
    const end = () => setOpen(false)
    window.addEventListener(SESSION_ENDED, end)
    return () => window.removeEventListener(SESSION_ENDED, end)
  }, [])

  return (
    <DialogTrigger
      isOpen={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (next) onOpen?.()
      }}
    >
      <Button>{label}</Button>
      <ModalOverlay className="overlay" isKeyboardDismissDisabled={busy}>
        <Modal className="modal">
          <Dialog>
            <Heading slot="title">{label}</Heading>
            {children({
              cancel: (
                <button type="button" disabled={busy} onClick={close}>
                  Cancel
                </button>
              ),
              close,
              onBusy: setBusy,
            })}
          </Dialog>
        </Modal>
      </ModalOverlay>
    </DialogTrigger>
  )
}

export default FormDialog
