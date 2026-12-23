import { useEffect, useRef, useState } from 'react'
import { uploadAsset } from './api.ts'

export type UploadResult = { id: number; folder: string; name: string; error?: string }

/** Uploads files one by one, so that one failure does not stop the rest. */
export function useUploads(onUploaded: () => void) {
  const [results, setResults] = useState<UploadResult[]>([])
  const [running, setRunning] = useState(0)
  const active = useRef(0)
  const nextId = useRef(0)

  /** Returns the files that could not be uploaded. */
  async function upload(folder: string, files: File[]) {
    // Files added while others are still going up join the same report.
    if (active.current === 0) setResults([])
    active.current += 1
    setRunning(active.current)
    const failed: File[] = []
    for (const file of files) {
      const result: UploadResult = { id: nextId.current++, folder, name: file.name }
      try {
        result.name = (await uploadAsset(folder, file)).name
        onUploaded()
      } catch (failure) {
        result.error = (failure as Error).message
        failed.push(file)
      }
      setResults((earlier) => [...earlier, result])
    }
    active.current -= 1
    setRunning(active.current)
    return failed
  }

  return { results, uploading: running > 0, upload }
}

/**
 * Takes over files dragged onto the page, which the browser would otherwise open in place of the
 * app. Without a handler they are ignored.
 */
export function useFileDrop(onFiles?: (files: File[]) => void) {
  useEffect(() => {
    function handle(event: DragEvent) {
      if (!event.dataTransfer?.types.includes('Files')) return
      event.preventDefault()
      if (event.type === 'drop') onFiles?.(Array.from(event.dataTransfer.files))
    }
    window.addEventListener('dragover', handle)
    window.addEventListener('drop', handle)
    return () => {
      window.removeEventListener('dragover', handle)
      window.removeEventListener('drop', handle)
    }
  }, [onFiles])
}
