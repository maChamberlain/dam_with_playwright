import { useState, type ReactNode } from 'react'

type Props = { startOpen: boolean; children: ReactNode }

/** What belongs to the open folder itself, behind one button. Closed at first, as most visits are for the files. */
function FolderSettings({ startOpen, children }: Props) {
  const [open, setOpen] = useState(startOpen)
  return (
    <>
      <button type="button" className="opens" aria-expanded={open} onClick={() => setOpen(!open)}>
        Folder settings
      </button>
      {/* Hidden rather than removed, so that closing it does not lose what is being typed. */}
      <section aria-label="Folder settings" className="panel folder-settings" hidden={!open}>
        {children}
      </section>
    </>
  )
}

export default FolderSettings
