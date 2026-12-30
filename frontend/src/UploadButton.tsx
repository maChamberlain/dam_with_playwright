import { useRef } from 'react'

/** Opens the file picker of the browser. What is picked there is uploaded at once. */
function UploadButton({ onUpload }: { onUpload: (files: File[]) => void }) {
  const box = useRef<HTMLInputElement>(null)
  return (
    <div className="upload">
      {/* The browser's own box says nothing about uploading, so the button stands in for it. */}
      <input
        ref={box}
        type="file"
        multiple
        hidden
        aria-label="File"
        onChange={(event) => {
          const files = Array.from(event.target.files ?? [])
          // Without this, picking the same file again would do nothing.
          event.target.value = ''
          if (files.length > 0) onUpload(files)
        }}
      />
      <button type="button" className="main" onClick={() => box.current?.click()}>
        <svg aria-hidden="true" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.8">
          <path d="M9 12V3M5.500 6.500 9 3l3.500 3.500M3 12v3h12v-3" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        Upload
      </button>
      <small>or drop files and folders on the page</small>
    </div>
  )
}

export default UploadButton
