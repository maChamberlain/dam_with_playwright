import { useState, type SubmitEvent } from 'react'
import { replaceContents, type Asset } from './api.ts'

type Props = { asset: Asset; onReplaced: (updated: Asset) => void }

/** Swaps the contents of a file for those of another, keeping everything else about it. */
function ReplaceForm({ asset, onReplaced }: Props) {
  const [chosen, setChosen] = useState<File>()
  const [error, setError] = useState('')
  const [replaced, setReplaced] = useState(false)
  const [sending, setSending] = useState(false)

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    if (!chosen) return
    const question = `Replace the contents of "${asset.name}" with "${chosen.name}"? The old contents cannot be brought back.`
    if (!window.confirm(question)) return
    setSending(true)
    setError('')
    setReplaced(false)
    try {
      const updated = await replaceContents(asset.path, chosen)
      form.reset()
      setChosen(undefined)
      setReplaced(true)
      onReplaced(updated)
    } catch (failure) {
      setError((failure as Error).message)
    } finally {
      setSending(false)
    }
  }

  return (
    <form onSubmit={submit}>
      <label>
        New contents{' '}
        <input
          type="file"
          disabled={sending}
          onChange={(event) => {
            setChosen(event.target.files?.[0])
            setReplaced(false)
          }}
        />
      </label>{' '}
      <button type="submit" disabled={!chosen || sending}>
        {sending ? 'Replacing…' : 'Replace contents'}
      </button>
      <p aria-live="polite">{replaced && 'Contents replaced'}</p>
      {error && <p role="alert">{error}</p>}
    </form>
  )
}

export default ReplaceForm
