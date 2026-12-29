import { useState } from 'react'

type Props = {
  label: string
  path: string
  /** What has to be freed before this can change: itself, a folder it is in, or nothing. */
  protectedBy?: string | null
  /** Whether they may turn it on and off. */
  allowed: boolean
  onSet: (on: boolean) => Promise<void>
}

/** Turns protection on or off, or says which folder it comes from. */
function Protection({ label, path, protectedBy, allowed, onSet }: Props) {
  // What was asked for, shown until the server has answered.
  const [wanted, setWanted] = useState<boolean>()
  const [error, setError] = useState('')

  if (protectedBy && protectedBy !== path) {
    return <p className="protection">Protected by the folder {protectedBy}. Turn it off there.</p>
  }

  if (!allowed) return protectedBy ? <p className="protection">Protected</p> : null

  async function change(on: boolean) {
    setWanted(on)
    setError('')
    try {
      await onSet(on)
    } catch (failure) {
      setError((failure as Error).message)
    } finally {
      setWanted(undefined)
    }
  }

  return (
    <div className="protection">
      <label>
        <input
          type="checkbox"
          checked={wanted ?? Boolean(protectedBy)}
          // Not disabled while it saves, as that would take the focus away.
          onChange={(event) => {
            if (wanted === undefined) change(event.target.checked)
          }}
        />{' '}
        {label}
      </label>
      {protectedBy && (
        <p>
          <small>Nothing can be changed, moved or deleted until you turn this off.</small>
        </p>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  )
}

export default Protection
