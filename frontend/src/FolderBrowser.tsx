import { useCallback, useEffect, useState, type SubmitEvent } from 'react'
import { createFolder, listFolders, type Folder } from './api.ts'

type Listing = { path: string; folders?: Folder[]; failed?: boolean }

function FolderBrowser() {
  const [path, setPath] = useState('/')
  const [listing, setListing] = useState<Listing>({ path: '/' })
  const [version, setVersion] = useState(0)

  useEffect(() => {
    // Aborting stops a slow response for a previous folder from replacing this one.
    const controller = new AbortController()
    listFolders(path, controller.signal)
      .then((folders) => setListing({ path, folders }))
      .catch(() => {
        if (!controller.signal.aborted) setListing({ path, failed: true })
      })
    return () => controller.abort()
  }, [path, version])

  const reload = useCallback(() => setVersion((current) => current + 1), [])
  const current = listing.path === path ? listing : { path }
  const segments = path.split('/').filter(Boolean)

  return (
    <section aria-label="Folders">
      <nav aria-label="Breadcrumb">
        <button type="button" onClick={() => setPath('/')}>
          All assets
        </button>
        {segments.map((segment, index) => (
          <button
            type="button"
            key={index}
            onClick={() => setPath(`/${segments.slice(0, index + 1).join('/')}`)}
          >
            {segment}
          </button>
        ))}
      </nav>

      {current.failed ? (
        <p role="alert">Cannot load folders</p>
      ) : !current.folders ? (
        <p>Loading folders…</p>
      ) : current.folders.length === 0 ? (
        <p>No folders yet</p>
      ) : (
        <ul>
          {current.folders.map((folder) => (
            <li key={folder.path}>
              <button type="button" onClick={() => setPath(folder.path)}>
                {folder.name}
              </button>
            </li>
          ))}
        </ul>
      )}

      {/* Keyed by path so a typed name or error does not follow you to another folder. */}
      <NewFolderForm key={path} parent={path} onCreated={reload} />
    </section>
  )
}

function NewFolderForm({ parent, onCreated }: { parent: string; onCreated: () => void }) {
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  async function submit(event: SubmitEvent) {
    event.preventDefault()
    setSaving(true)
    setError('')
    try {
      await createFolder(parent, name)
      setName('')
      onCreated()
    } catch (failure) {
      setError((failure as Error).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={submit}>
      <label>
        New folder name <input value={name} onChange={(event) => setName(event.target.value)} />
      </label>{' '}
      <button type="submit" disabled={saving}>
        Create folder
      </button>
      {error && <p role="alert">{error}</p>}
    </form>
  )
}

export default FolderBrowser
