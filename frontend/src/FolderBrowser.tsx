import { useCallback, useEffect, useState, type SubmitEvent } from 'react'
import AssetList from './AssetList.tsx'
import DeleteButton from './DeleteButton.tsx'
import FolderAttachments from './FolderAttachments.tsx'
import MoveForm from './MoveForm.tsx'
import Permissions from './Permissions.tsx'
import Protection from './Protection.tsx'
import SelectBox from './SelectBox.tsx'
import SelectionBar from './SelectionBar.tsx'
import Trash from './Trash.tsx'
import UploadForm from './UploadForm.tsx'
import {
  can,
  createFolder,
  deleteFolder,
  getFolderState,
  listFolders,
  moveFolder,
  protectFolder,
  type Folder,
  type FolderState,
} from './api.ts'
import { parentOf } from './paths.ts'
import { useSelection, type Item } from './selection.ts'
import { useFileDrop, useUploads } from './uploads.ts'

type Listing = { path: string; folders?: Folder[]; failed?: boolean }

const asItem = ({ name, path }: Folder): Item => ({ kind: 'folder', name, path })

type Props = {
  /** Files can be dropped on it. Not while something else is shown. */
  active?: boolean
  /** A change loads everything again. */
  visit?: number
  /** Owners also see who may do what. */
  owner?: boolean
}

function FolderBrowser({ active = true, visit = 0, owner = false }: Props) {
  const [path, setPath] = useState('/')
  const [listing, setListing] = useState<Listing>({ path: '/' })
  const [known, setKnown] = useState<{ path: string } & FolderState>()
  const [changes, setChanges] = useState(0)
  const version = changes + visit
  // While this is set, the search results replace the open folder.
  const [search, setSearch] = useState<string>()
  const [inTrash, setInTrash] = useState(false)
  // The folder that was opened for its attachments. The count makes opening the same one again work.
  const [opened, setOpened] = useState({ path: '', count: 0 })

  useEffect(() => {
    // Aborting stops a slow response for a previous folder from replacing this one.
    const controller = new AbortController()
    listFolders(path, controller.signal)
      .then((folders) => setListing({ path, folders }))
      .catch(() => {
        if (!controller.signal.aborted) setListing({ path, failed: true })
      })
    getFolderState(path, controller.signal)
      .then((state) => setKnown({ path, ...state }))
      // Without an answer everything is offered, and the server refuses what is not possible.
      .catch(() => {})
    return () => controller.abort()
  }, [path, version])

  const reload = useCallback(() => setChanges((current) => current + 1), [])

  function openAttachments(folder: string) {
    setSearch(undefined)
    setPath(folder)
    setOpened(({ count }) => ({ path: folder, count: count + 1 }))
  }

  const current = listing.path === path ? listing : { path }
  const state = known?.path === path ? known : undefined
  const free = !state?.protectedBy
  const editable = free && can(state, 'edit')
  const segments = path.split('/').filter(Boolean)
  // Held here so that the report of an upload outlasts a look at another folder or a search.
  const uploads = useUploads(reload)
  const place = inTrash ? 'trash' : search === undefined ? `folder:${path}` : `search:${search}`
  const selection = useSelection(place, reload)
  // Search results and the trash are not folders, so files dropped on them have nowhere to go.
  useFileDrop(active && search === undefined && !inTrash && editable ? (reading) => uploads.uploadDrop(path, reading) : undefined)

  if (inTrash) {
    return (
      <Trash
        onClose={() => {
          setInTrash(false)
          // Something may have been restored.
          reload()
        }}
      />
    )
  }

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
        <SelectionBar selection={selection} />
        <div className="panels">
          <AssetList
            key={`search:${search}`}
            search={search}
            version={version}
            selection={selection}
            owner={owner}
            onOpenFolder={openAttachments}
          />
        </div>
      </section>
    )
  }

  return (
    <section aria-label="Folders" className="browser">
      {/* Keyed apart from the one above the results, so clearing a search empties the box. */}
      <SearchForm key="browse" onSearch={setSearch} />

      <nav aria-label="Breadcrumb">
        <h2>Location</h2>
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

      <button type="button" className="open-trash" onClick={() => setInTrash(true)}>
        Trash
      </button>

      <SelectionBar selection={selection} />

      <div className="panels">
        <section aria-label="Folder list" className="panel folders">
          <h2>Folders</h2>
          {current.failed ? (
            <p role="alert">Cannot load folders</p>
          ) : !current.folders ? (
            <p>Loading folders…</p>
          ) : current.folders.length === 0 ? (
            <p>No folders yet</p>
          ) : (
            <>
              <label>
                <SelectBox
                  label="Select all folders"
                  items={current.folders.map(asItem)}
                  selection={selection}
                />{' '}
                Select all
              </label>
              <ul>
                {current.folders.map((folder) => (
                  <li key={folder.path}>
                    <SelectBox
                      label={`Select folder ${folder.name}`}
                      items={[asItem(folder)]}
                      selection={selection}
                    />
                    <button type="button" onClick={() => setPath(folder.path)}>
                      {folder.name}
                    </button>
                    {folder.protectedBy && <small className="protected">Protected</small>}
                  </li>
                ))}
              </ul>
            </>
          )}

          {/* Keyed by path so a typed name or error does not follow you to another folder. */}
          {editable && <NewFolderForm key={path} parent={path} onCreated={reload} />}

          {segments.length > 0 && (
            <Protection
              key={`protection:${path}`}
              label="Protect folder and everything in it"
              path={path}
              protectedBy={state?.protectedBy}
              allowed={can(state, 'protect')}
              onSet={async (on) => {
                const changed = await protectFolder(path, on)
                setKnown({ path, protectedBy: changed.protectedBy, may: changed.may })
                reload()
              }}
            />
          )}

          {owner && <Permissions key={`permissions:${path}`} path={path} />}

          {can(state, 'view') && (
            <FolderAttachments
              key={`attachments:${path}:${opened.path === path ? opened.count : ''}`}
              path={path}
              version={version}
              startOpen={opened.path === path}
              readOnly={!free || !can(state, 'attach')}
              onChanged={reload}
            />
          )}

          {segments.length > 0 && editable && (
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

          {segments.length > 0 && editable && (
            <DeleteButton
              key={`delete:${path}`}
              label="Delete folder"
              question={`Move the folder "${segments.at(-1)}" and everything in it to the trash?`}
              onDelete={async () => {
                await deleteFolder(path)
                const parent = parentOf(path)
                // Stay put if the user has already moved somewhere else.
                setPath((current) => (current === path ? parent : current))
                reload()
              }}
            />
          )}
        </section>
        {/* Keyed by path so each folder opens at its first page. */}
        <AssetList
          key={`files:${path}`}
          folder={path}
          version={version}
          selection={selection}
          owner={owner}
          onOpenFolder={openAttachments}
        >
          {editable && (
            <UploadForm
              results={uploads.results.filter((result) => result.folder === path)}
              progress={uploads.progress}
              onUpload={(files) => uploads.upload(path, files)}
            />
          )}
        </AssetList>
      </div>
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
      <h2>Search</h2>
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

export default FolderBrowser
