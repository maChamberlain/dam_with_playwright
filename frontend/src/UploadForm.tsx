import { useState, type SubmitEvent } from 'react'
import type { UploadResult } from './uploads.ts'

type Props = {
  results: UploadResult[]
  /** Set while files are being uploaded. */
  progress?: { done: number; total: number }
  onUpload: (files: File[]) => Promise<File[]>
}

function UploadForm({ results, progress, onUpload }: Props) {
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
      <button type="submit" disabled={chosen.length === 0 || progress !== undefined}>
        {progress ? 'Uploading…' : 'Upload'}
      </button>
      <p>You can also drag files and folders onto the page.</p>
      {progress && progress.total > 0 && (
        <p>
          {`${progress.done} of ${progress.total} ${progress.total === 1 ? 'file' : 'files'} done`}{' '}
          <progress aria-label="Upload progress" value={progress.done} max={progress.total} />
        </p>
      )}
      <div aria-live="polite">
        {results.map((result) => !result.error && <p key={result.id}>{describe(result)}</p>)}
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

function describe({ name, files }: UploadResult) {
  if (files === undefined) return `Uploaded ${name}`
  return `Uploaded folder ${name} with ${files === 1 ? '1 file' : `${files} files`}`
}

export default UploadForm
