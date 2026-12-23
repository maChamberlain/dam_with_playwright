import { useState, type SubmitEvent } from 'react'
import type { UploadResult } from './uploads.ts'

type Props = {
  results: UploadResult[]
  uploading: boolean
  onUpload: (files: File[]) => Promise<File[]>
}

function UploadForm({ results, uploading, onUpload }: Props) {
  const [chosen, setChosen] = useState<File[]>([])

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    // Only the failed files stay chosen, so trying again does not resend the others.
    const failed = await onUpload(chosen)
    setChosen(failed)
    if (failed.length === 0) form.reset()
  }

  return (
    <form onSubmit={submit}>
      <label>
        File{' '}
        <input type="file" multiple onChange={(event) => setChosen(Array.from(event.target.files ?? []))} />
      </label>{' '}
      <button type="submit" disabled={chosen.length === 0 || uploading}>
        {uploading ? 'Uploading…' : 'Upload'}
      </button>
      <p>You can also drag files onto the page.</p>
      <div aria-live="polite">
        {results.map((result) => !result.error && <p key={result.id}>Uploaded {result.name}</p>)}
      </div>
      {results.map(
        (result) =>
          result.error && (
            <p key={result.id} role="alert">
              {result.name}: {result.error}
            </p>
          ),
      )}
    </form>
  )
}

export default UploadForm
