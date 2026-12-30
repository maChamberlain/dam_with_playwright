import { useEffect, useState } from 'react'
import { can, listTrashContents, type TrashContent } from './api.ts'
import { readableSize } from './sizes.ts'

type Props = {
  /** The item in the trash. */
  id: string
  /** The folder in it to show, by where it was. */
  path: string
  name: string
  /** A change loads it again, as part of it may have been restored. */
  version: string
  restoring: boolean
  onRestore: (part: TrashContent) => void
}

/** What is in a deleted folder. A folder in it shows its own when asked. */
function TrashContents({ path, name, ...rest }: Props) {
  const { id, version, restoring, onRestore } = rest
  const [found, setFound] = useState<TrashContent[]>()
  const [failed, setFailed] = useState(false)
  const [opened, setOpened] = useState<string[]>([])

  useEffect(() => {
    const controller = new AbortController()
    listTrashContents(id, path, controller.signal)
      .then((contents) => {
        setFound(contents)
        setFailed(false)
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true)
      })
    return () => controller.abort()
  }, [id, path, version])

  if (failed) return <p role="alert">Cannot load what is in it</p>
  if (!found) return <p>Loading…</p>
  if (found.length === 0) return <p>This folder is empty</p>
  return (
    <ul aria-label={`Contents of ${name}`} className="trash-contents">
      {found.map((content) => {
        const open = opened.includes(content.path)
        return (
          <li key={content.path}>
            {content.kind === 'folder' ? (
              <button
                type="button"
                className="opens"
                aria-label={`Contents of ${content.name}`}
                aria-expanded={open}
                onClick={() =>
                  setOpened(open ? opened.filter((each) => each !== content.path) : [...opened, content.path])
                }
              >
                <svg aria-hidden="true" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.6">
                  <path d="M2 14V4h5l2 2h7v8z" strokeLinejoin="round" />
                </svg>
                {content.name}
              </button>
            ) : (
              <>
                <span>{content.name}</span>
                <small>{readableSize(content.size ?? 0)}</small>
              </>
            )}
            {can(content, 'edit') && (
              <button
                type="button"
                aria-label={`Restore ${content.name}`}
                disabled={restoring}
                onClick={() => onRestore(content)}
              >
                Restore
              </button>
            )}
            {open && <TrashContents {...rest} path={content.path} name={content.name} />}
          </li>
        )
      })}
    </ul>
  )
}

export default TrashContents
