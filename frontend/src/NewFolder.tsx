import { useState, type SubmitEvent } from 'react'
import { createFolder } from './api.ts'

/** A button that opens a small form. It stays open after creating one, as the next often follows. */
function NewFolder({ parent, onCreated }: { parent: string; onCreated: () => void }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" className="opens" aria-expanded={open} onClick={() => setOpen(!open)}>
        New folder
      </button>
      {open && <NewFolderForm parent={parent} onCreated={onCreated} />}
    </>
  )
}

function NewFolderForm({ parent, onCreated }: { parent: string; onCreated: () => void }) {
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  async function submit(event: SubmitEvent) {
    event.preventDefault()
    setSaving(true)
    setError('')
    try {
      await createFolder(parent, name)
      setName('')
      onCreated()
    } catch (failure) {
      setError((failure as Error).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={submit}>
      <label>
        {/* It was asked for just now, to type in. */}
        New folder name <input autoFocus value={name} onChange={(event) => setName(event.target.value)} />
      </label>{' '}
      <button type="submit" className="main" disabled={saving}>
        Create folder
      </button>
      <small>It goes into {parent === '/' ? 'All assets' : parent}</small>
      {error && <p role="alert">{error}</p>}
    </form>
  )
}

export default NewFolder
