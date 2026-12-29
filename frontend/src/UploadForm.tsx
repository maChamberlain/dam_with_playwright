import { useRef, useState, type SubmitEvent } from 'react'

type Props = {
  uploading: boolean
  onUpload: (files: File[]) => Promise<File[]>
}

function UploadForm({ uploading, onUpload }: Props) {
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
    <form className="upload" onSubmit={submit}>
      <label>
        <span className="unseen">File</span>
        <input type="file" multiple onChange={(event) => choose(Array.from(event.target.files ?? []))} />
      </label>
      <button type="submit" className="main" disabled={chosen.length === 0 || uploading}>
        {uploading ? 'Uploading…' : 'Upload'}
      </button>
      <small>or drop files and folders on the page</small>
    </form>
  )
}

export default UploadForm
