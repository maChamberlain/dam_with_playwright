import { useRef, useState, type SubmitEvent } from 'react'
import type { UploadResult } from './uploads.ts'

type Props = {
  results: UploadResult[]
  /** Set while files are being uploaded. */
  progress?: { done: number; total: number }
  onUpload: (files: File[]) => Promise<File[]>
}

function UploadForm({ results, progress, onUpload }: Props) {
  const [chosen, setChosen] = useState<File[]>([])
  const latest = useRef(chosen)

  function choose(files: File[]) {
    latest.current = files
    setChosen(files)
  }

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const failed = await onUpload(chosen)
    // Files picked in the meantime are the ones to upload next.
    if (latest.current !== chosen) return
    // Only the failed files stay chosen, so trying again does not resend the others.
    choose(failed)
    if (failed.length === 0) form.reset()
  }

  return (
    <form onSubmit={submit}>
      <label>
        File{' '}
        <input type="file" multiple onChange={(event) => choose(Array.from(event.target.files ?? []))} />
      </label>{' '}
      <button type="submit" className="main" disabled={chosen.length === 0 || progress !== undefined}>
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
