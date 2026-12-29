import { useState, type SubmitEvent } from 'react'
import { replaceContents, type Asset } from './api.ts'
import type { InDialog } from './FormDialog.tsx'

type Props = { asset: Asset; onReplaced: (updated: Asset) => void; dialog: InDialog }

/** Swaps the contents of a file for those of another, keeping everything else about it. */
function ReplaceForm({ asset, onReplaced, dialog }: Props) {
  const [chosen, setChosen] = useState<File>()
  const [error, setError] = useState('')
  const [sending, setSending] = useState(false)

  async function submit(event: SubmitEvent) {
    event.preventDefault()
    if (!chosen) return
    const question = `Replace the contents of "${asset.name}" with "${chosen.name}"? The old contents cannot be brought back.`
    if (!window.confirm(question)) return
    setSending(true)
    dialog.onBusy(true)
    setError('')
    try {
      onReplaced(await replaceContents(asset.path, chosen))
      dialog.close()
    } catch (failure) {
      setError((failure as Error).message)
    } finally {
      setSending(false)
      dialog.onBusy(false)
    }
  }

  return (
    <form onSubmit={submit}>
      <label>
        New contents{' '}
        <input
          type="file"
          disabled={sending}
          autoFocus
          onChange={(event) => setChosen(event.target.files?.[0])}
        />
      </label>{' '}
      <button type="submit" className="main" disabled={!chosen || sending}>
        {sending ? 'Replacing…' : 'Replace contents'}
      </button>{' '}
      {dialog.cancel}
      {error && <p role="alert">{error}</p>}
    </form>
  )
}

export default ReplaceForm
