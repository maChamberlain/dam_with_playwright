import type { UploadResult } from './uploads.ts'

type Props = {
  results: UploadResult[]
  /** Set while files are being uploaded. */
  progress?: { done: number; total: number }
  onRetry: (files: File[]) => void
}

/** How far the uploads are, and what became of each. */
function UploadReport({ results, progress, onRetry }: Props) {
  const failed = results.flatMap(({ file }) => file ?? [])
  return (
    <div className="upload-report">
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
      {/* Not while others are going up, as the report would then name them twice. */}
      {failed.length > 0 && !progress && (
        <button type="button" onClick={() => onRetry(failed)}>
          Try failed files again
        </button>
      )}
    </div>
  )
}

function describe({ name, files }: UploadResult) {
  if (files === undefined) return `Uploaded ${name}`
  return `Uploaded folder ${name} with ${files === 1 ? '1 file' : `${files} files`}`
}

export default UploadReport
