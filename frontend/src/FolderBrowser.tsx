import { useCallback, useEffect, useState, type SubmitEvent } from 'react'
import AssetList from './AssetList.tsx'
import DeleteButton from './DeleteButton.tsx'
import MoveForm from './MoveForm.tsx'
import { createFolder, deleteFolder, listFolders, moveFolder, uploadAsset, type Folder } from './api.ts'
import { parentOf } from './paths.ts'

type Listing = { path: string; folders?: Folder[]; failed?: boolean }

function FolderBrowser() {
  const [path, setPath] = useState('/')
  const [listing, setListing] = useState<Listing>({ path: '/' })
  const [version, setVersion] = useState(0)
  // While this is set, the search results replace the open folder.
  const [search, setSearch] = useState<string>()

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

  if (search !== undefined) {
    return (
      <section aria-label="Search">
        <SearchForm
          key="results"
          searched={search}
          onSearch={(text) => {
            setSearch(text)
            // Searching for the same text again asks the server again.
            reload()
          }}
          onClear={() => setSearch(undefined)}
        />
        <AssetList key={`search:${search}`} search={search} version={version} />
      </section>
    )
  }

  return (
    <section aria-label="Folders">
      {/* Keyed apart from the one above the results, so clearing a search empties the box. */}
      <SearchForm key="browse" onSearch={setSearch} />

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

      {segments.length > 0 && (
        <MoveForm
          key={`move:${path}`}
          path={path}
          nameLabel="Folder name"
          folderLabel="Inside folder"
          button="Rename or move folder"
          onMove={async (destination) => {
            const moved = await moveFolder(path, destination)
            // Stay put if the user has already moved somewhere else.
            setPath((current) => (current === path ? moved.path : current))
            reload()
          }}
        />
      )}

      {segments.length > 0 && (
        <DeleteButton
          key={`delete:${path}`}
          label="Delete folder"
          question={`Delete the folder "${segments.at(-1)}" and everything in it? This cannot be undone.`}
          onDelete={async () => {
            await deleteFolder(path)
            const parent = parentOf(path)
            // Stay put if the user has already moved somewhere else.
            setPath((current) => (current === path ? parent : current))
            reload()
          }}
        />
      )}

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
      <UploadForm key={`upload:${path}`} folder={path} onUploaded={reload} />
      {/* Keyed by path so each folder opens at its first page. */}
      <AssetList key={`files:${path}`} folder={path} version={version} />
    </section>
  )
}

type SearchProps = {
  searched?: string
  onSearch: (text: string) => void
  onClear?: () => void
}

function SearchForm({ searched = '', onSearch, onClear }: SearchProps) {
  const [text, setText] = useState(searched)

  function submit(event: SubmitEvent) {
    event.preventDefault()
    if (text.trim()) onSearch(text.trim())
  }

  return (
    <form role="search" onSubmit={submit}>
      <label>
        Search all files <input type="search" value={text} onChange={(event) => setText(event.target.value)} />
      </label>{' '}
      <button type="submit">Search</button>
      {onClear && (
        <>
          {' '}
          <button type="button" onClick={onClear}>
            Clear search
          </button>
        </>
      )}
    </form>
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

function UploadForm({ folder, onUploaded }: { folder: string; onUploaded: () => void }) {
  const [file, setFile] = useState<File>()
  const [uploaded, setUploaded] = useState('')
  const [error, setError] = useState('')
  const [uploading, setUploading] = useState(false)

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!file) return
    const form = event.currentTarget
    setUploading(true)
    setUploaded('')
    setError('')
    try {
      const asset = await uploadAsset(folder, file)
      setUploaded(asset.name)
      setFile(undefined)
      form.reset()
      onUploaded()
    } catch (failure) {
      setError((failure as Error).message)
    } finally {
      setUploading(false)
    }
  }

  return (
    <form onSubmit={submit}>
      <label>
        File <input type="file" onChange={(event) => setFile(event.target.files?.[0])} />
      </label>{' '}
      <button type="submit" disabled={!file || uploading}>
        {uploading ? 'Uploading…' : 'Upload'}
      </button>
      <p aria-live="polite">{uploaded && `Uploaded ${uploaded}`}</p>
      {error && <p role="alert">{error}</p>}
    </form>
  )
}

export default FolderBrowser
