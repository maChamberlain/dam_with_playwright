import { useState, type SubmitEvent } from 'react'
import type { Destination } from './api.ts'
import { parentOf } from './paths.ts'

type Props = {
  path: string
  nameLabel: string
  folderLabel: string
  button: string
  onMove: (destination: Destination) => Promise<void>
}

/** Renames something, moves it, or both, and says why if it could not. */
function MoveForm({ path, nameLabel, folderLabel, button, onMove }: Props) {
  const [name, setName] = useState(path.slice(path.lastIndexOf('/') + 1))
  const [folder, setFolder] = useState(parentOf(path))
  const [error, setError] = useState('')
  const [moving, setMoving] = useState(false)

  async function submit(event: SubmitEvent) {
    event.preventDefault()
    setMoving(true)
    setError('')
    try {
      await onMove({ folder, name })
    } catch (failure) {
      setError((failure as Error).message)
    } finally {
      setMoving(false)
    }
  }

  return (
    <form onSubmit={submit}>
      <label>
        {nameLabel} <input value={name} onChange={(event) => setName(event.target.value)} />
      </label>{' '}
      <label>
        {folderLabel} <input value={folder} onChange={(event) => setFolder(event.target.value)} />
      </label>{' '}
      <button type="submit" disabled={moving}>
        {button}
      </button>
      {error && <p role="alert">{error}</p>}
    </form>
  )
}

export default MoveForm
