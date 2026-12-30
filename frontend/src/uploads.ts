import { useEffect, useRef, useState } from 'react'
import { ensureFolder, uploadAsset } from './api.ts'
import { readDrop, type Dropped } from './drops.ts'
import { DRAG_TYPE } from './moving.ts'
import { parentOf } from './paths.ts'

export type UploadResult = {
  id: number
  /** The folder that was open. */
  folder: string
  name: string
  error?: string
  /** The file, if it failed and can be tried again. */
  file?: File
  /** For a folder, how many files were uploaded into it. */
  files?: number
}

/**
 * Uploads files one by one, so that one failure does not stop the rest. Uploads started while
 * others are still going wait their turn.
 */
export function useUploads(onUploaded: () => void) {
  const [results, setResults] = useState<UploadResult[]>([])
  const [progress, setProgress] = useState<{ done: number; total: number }>()
  const queue = useRef<Promise<unknown>>(Promise.resolve())
  const queued = useRef(0)
  const nextId = useRef(0)
  const uploading = progress !== undefined

  useEffect(() => {
    if (!uploading) return
    // The browser asks before leaving, in its own words, as that would stop the uploads.
    const ask = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', ask)
    return () => window.removeEventListener('beforeunload', ask)
  }, [uploading])

  /** Runs the work once everything before it is finished. */
  function enqueue<T>(work: () => Promise<T>): Promise<T> {
    // Files added while others are still going up join the same report.
    if (queued.current === 0) {
      setResults([])
      setProgress({ done: 0, total: 0 })
    }
    queued.current += 1
    const result = queue.current.then(work).finally(() => {
      queued.current -= 1
      if (queued.current === 0) setProgress(undefined)
    })
    queue.current = result.catch(() => {})
    return result
  }

  const count = (done: number, total: number) =>
    setProgress((current) => current && { done: current.done + done, total: current.total + total })

  function report(result: Omit<UploadResult, 'id'>) {
    const id = nextId.current++
    setResults((earlier) => [...earlier, { ...result, id }])
  }

  function upload(folder: string, files: File[]) {
    void enqueue(async () => {
      for (const file of files) {
        try {
          const { name } = await uploadAsset(folder, file)
          onUploaded()
          report({ folder, name })
        } catch (failure) {
          report({ folder, name: file.name, error: (failure as Error).message, file })
        }
        count(1, 0)
      }
    })
    count(0, files.length)
  }

  /** Creates the dropped folders in the open one, and uploads every file to its place. */
  function uploadDrop(open: string, reading: Promise<Dropped>) {
    void enqueue(async () => sendDrop(open, await reading))
    // Counted as soon as it is read, even if its turn comes later.
    void reading.then(({ files }) => count(0, files.length))
  }

  async function sendDrop(open: string, { folders, files, unreadable }: Dropped) {
    for (const name of unreadable) report({ folder: open, name, error: 'Could not read it' })
    const placeOf = (folder: string) => `${open}/${folder}`.replace(/^\/+|\/+$/g, '').replace(/^/, '/')
    const missing: string[] = []
    const isMissing = (folder: string) => missing.some((gone) => `${folder}/`.startsWith(`${gone}/`))
    for (const folder of folders) {
      // The folder it is in was reported, which covers this one.
      if (isMissing(folder)) continue
      const place = placeOf(folder)
      try {
        await ensureFolder(parentOf(place), place.slice(place.lastIndexOf('/') + 1))
      } catch (failure) {
        missing.push(folder)
        report({ folder: open, name: folder, error: `${(failure as Error).message}. Nothing in it was uploaded` })
      }
    }
    if (folders.length > 0) onUploaded()

    const counts = new Map(folders.filter((folder) => !folder.includes('/') && !isMissing(folder)).map((folder) => [folder, 0]))
    for (const { folder, file } of files) {
      if (isMissing(folder)) {
        count(1, 0)
        continue
      }
      try {
        const { name } = await uploadAsset(placeOf(folder), file)
        const [top] = folder.split('/')
        if (top) counts.set(top, counts.get(top)! + 1)
        else report({ folder: open, name })
      } catch (failure) {
        const name = folder ? `${folder}/${file.name}` : file.name
        // One from a dropped folder is dropped again with it, as it would lose its place.
        report({ folder: open, name, error: (failure as Error).message, file: folder ? undefined : file })
      }
      count(1, 0)
    }
    for (const [name, uploaded] of counts) report({ folder: open, name, files: uploaded })
    onUploaded()
  }

  return { results, progress, upload, uploadDrop }
}

/**
 * Takes over files and folders dragged onto the page, which the browser would otherwise open in
 * place of the app. Without a handler they are ignored.
 */
export function useFileDrop(onDrop?: (reading: Promise<Dropped>) => void) {
  useEffect(() => {
    function handle(event: DragEvent) {
      if (!event.dataTransfer?.types.includes('Files')) return
      // A browser adds this to a drag of a picture on the page, too.
      if (event.dataTransfer.types.includes(DRAG_TYPE)) return
      // An open dialog covers the page, so only its own box takes a file.
      const covered = document.querySelector('.overlay') !== null
      if (covered && event.target instanceof HTMLInputElement && event.target.type === 'file') return
      event.preventDefault()
      if (event.type === 'drop' && !covered) onDrop?.(readDrop(event.dataTransfer))
    }
    window.addEventListener('dragover', handle)
    window.addEventListener('drop', handle)
    return () => {
      window.removeEventListener('dragover', handle)
      window.removeEventListener('drop', handle)
    }
  }, [onDrop])
}
