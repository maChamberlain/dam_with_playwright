import { useState, type SubmitEvent } from 'react'
import type { Destination } from './api.ts'
import type { InDialog } from './FormDialog.tsx'
import { parentOf } from './paths.ts'

type Props = {
  path: string
  nameLabel: string
  folderLabel: string
  button: string
  onMove: (destination: Destination) => Promise<void>
  dialog?: InDialog
}

/** Renames something, moves it, or both, and says why if it could not. */
function MoveForm({ path, nameLabel, folderLabel, button, onMove, dialog }: Props) {
  const [name, setName] = useState(path.slice(path.lastIndexOf('/') + 1))
  const [folder, setFolder] = useState(parentOf(path))
  const [error, setError] = useState('')
  const [moving, setMoving] = useState(false)

  async function submit(event: SubmitEvent) {
    event.preventDefault()
    setMoving(true)
    dialog?.onBusy(true)
    setError('')
    try {
      await onMove({ folder, name })
      dialog?.close()
    } catch (failure) {
      setError((failure as Error).message)
    } finally {
      setMoving(false)
      dialog?.onBusy(false)
    }
  }

  return (
    <form onSubmit={submit}>
      <label>
        {nameLabel}{' '}
        <input value={name} autoFocus={Boolean(dialog)} onChange={(event) => setName(event.target.value)} />
      </label>{' '}
      <label>
        {folderLabel} <input value={folder} onChange={(event) => setFolder(event.target.value)} />
      </label>{' '}
      <button type="submit" className={dialog && 'main'} disabled={moving}>
        {button}
      </button>{' '}
      {dialog?.cancel}
      {error && <p role="alert">{error}</p>}
    </form>
  )
}

export default MoveForm
