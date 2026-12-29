import { useEffect, useState } from 'react'
import { listApplying, type Applying } from './api.ts'

type Props = { path: string; version: number; onOpenFolder: (path: string) => void }

/** What counts for a file because it is attached to a folder that the file is in. */
function FromFolders({ path, version, onOpenFolder }: Props) {
  const [applying, setApplying] = useState<Applying[]>([])
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    listApplying(path, controller.signal)
      .then((found) => {
        setApplying(found.filter(({ kind }) => kind === 'folder'))
        setFailed(false)
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true)
      })
    return () => controller.abort()
  }, [path, version])

  // Said, as someone could otherwise think that there is nothing.
  if (failed) return <p role="alert">Cannot load what is attached to the folders</p>
  if (applying.length === 0) return null
  return (
    <div className="from-folders">
      <h4 id="from-folders">From folders</h4>
      <ul aria-labelledby="from-folders">
        {applying.map(({ from, name }) => (
          <li key={`${from}/${name}`}>
            <span>
              {name} from{' '}
              <button type="button" onClick={() => onOpenFolder(from)}>
                {from === '/' ? 'All assets' : from}
              </button>
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

export default FromFolders
