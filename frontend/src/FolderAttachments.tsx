import { useEffect, useState } from 'react'
import Attachments from './Attachments.tsx'
import { listFolderAttachments, type Attachment } from './api.ts'

type Props = {
  path: string
  /** A change loads them again. */
  version: number
  startOpen: boolean
  readOnly: boolean
  onChanged: () => void
}

/** What is attached to the open folder. Closed at first, as most folders have nothing. */
function FolderAttachments({ path, version, startOpen, readOnly, onChanged }: Props) {
  const [open, setOpen] = useState(startOpen)
  const [attachments, setAttachments] = useState<Attachment[]>()
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    listFolderAttachments(path, controller.signal)
      .then((found) => {
        setAttachments(found)
        setFailed(false)
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true)
      })
    return () => controller.abort()
  }, [path, version])

  if (failed) return <p role="alert">Cannot load the folder attachments</p>
  if (!attachments) return null
  return (
    <div className="folder-attachments">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
        Folder attachments ({attachments.length})
      </button>
      {/* Hidden rather than removed, so that closing it does not lose what is being typed. */}
      <div hidden={!open}>
        <Attachments
          label="Folder attachments"
          help={`These also count for every file${path === '/' ? '' : ' in this folder and in the folders inside it'}.`}
          owner={{ kind: 'folder', path }}
          attachments={attachments}
          readOnly={readOnly}
          onChanged={(changed) => {
            setAttachments(changed)
            onChanged()
          }}
        />
      </div>
    </div>
  )
}

export default FolderAttachments
