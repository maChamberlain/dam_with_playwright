import { useEffect, useRef, useState } from 'react'
import AssetDetails from './AssetDetails.tsx'
import { can, listAssets, searchAssets, thumbnailUrl, type Asset, type AssetPage, type FoundFolder } from './api.ts'
import type { Dragging } from './moving.ts'
import { parentOf } from './paths.ts'
import SelectBox from './SelectBox.tsx'
import type { Item, Selection } from './selection.ts'
import { readableSize } from './sizes.ts'
import type { Trashed } from './undo.ts'
import type { View } from './view.ts'

const PAGE_SIZE = 20
const RECHECK_MS = 1000

type Listing = { offset: number; page?: AssetPage; failed?: boolean }

type Props = ({ folder: string; search?: never } | { search: string; folder?: never }) & {
  version: number
  selection: Selection
  view: View
  onView: (view: View) => void
  dragging: Dragging
  owner: boolean
  onTrashed: (trashed: Trashed[]) => void
  /** Opens a folder at its attachments. */
  onOpenFolder: (path: string) => void
}

const asItem = ({ name, path }: Asset): Item => ({ kind: 'file', name, path })

/** The files of one folder (of every folder, for the top one), or those a search finds, with the details of the
 * one that is open in a panel beside them. A change of version loads them again. */
function AssetList({ folder, search, version, selection, view, onView, dragging, owner, onTrashed, onOpenFolder }: Props) {
  // Files from several folders are listed, so each one says where it is.
  const everywhere = search !== undefined || folder === '/'
  const [offset, setOffset] = useState(0)
  const [listing, setListing] = useState<Listing>({ offset: 0 })

  const [check, setCheck] = useState(0)
  // The id stays the same when the file is renamed, so what is being typed about it is kept.
  const [selected, setSelected] = useState<{ path: string; id: number }>()
  const nextId = useRef(0)
  const openButton = useRef<HTMLButtonElement>(null)
  const [movedTo, setMovedTo] = useState('')
  // A file that was just moved, until the list has been loaded again.
  const justMoved = useRef<string>(undefined)

  useEffect(() => {
    const controller = new AbortController()
    const request =
      search === undefined
        ? listAssets(folder, offset, PAGE_SIZE, controller.signal)
        : searchAssets(search, offset, PAGE_SIZE, controller.signal)
    request
      .then((page) => {
        // Deleting can empty the last page, so step back to the one before it.
        if (page.items.length === 0 && offset > 0) setOffset(Math.max(0, offset - PAGE_SIZE))
        else {
          setListing({ offset, page })
          const moved = justMoved.current
          justMoved.current = undefined
          // Its new name can put it on another page.
          if (moved && !page.items.some((asset) => asset.path === moved)) setMovedTo(moved)
        }
      })
      .catch(() => {
        if (controller.signal.aborted) return
        // What was already loaded stays, with any details that are open.
        setListing((current) => ({ offset, page: current.offset === offset ? current.page : undefined, failed: true }))
      })
    return () => controller.abort()
  }, [folder, search, offset, version, check])

  // Thumbnails are made after the upload returns, so ask again while any are still to come.
  useEffect(() => {
    if (!listing.page?.items.some((asset) => asset.thumbnail === 'pending')) return
    const timer = setTimeout(() => setCheck((current) => current + 1), RECHECK_MS)
    return () => clearTimeout(timer)
  }, [listing])

  const { page, failed } = listing.offset === offset ? listing : ({ offset } as Listing)

  function showSaved(updated: Asset) {
    setListing((current) => {
      if (!current.page) return current
      const items = current.page.items.map((asset) => (asset.path === updated.path ? updated : asset))
      return { ...current, page: { ...current.page, items } }
    })
    // Also reload, which drops any earlier request that could bring the old details back.
    setCheck((current) => current + 1)
  }

  function showMoved(from: string, moved: Asset) {
    selection.drop(from)
    // A list that covers every folder still has the file after a move.
    const stayed = everywhere || parentOf(moved.path) === folder
    setMovedTo(stayed ? '' : moved.path)
    // A renamed file is still here, so keep its details open under the new path.
    setSelected((current) => (stayed && current ? { ...current, path: moved.path } : undefined))
    if (stayed) {
      justMoved.current = moved.path
      setListing((current) => {
        if (!current.page) return current
        const items = current.page.items.map((asset) => (asset.path === from ? moved : asset))
        return { ...current, page: { ...current.page, items } }
      })
    }
    setCheck((current) => current + 1)
  }

  const notice = <p aria-live="polite">{movedTo && `Moved to ${movedTo}`}</p>

  function show(asset: Asset) {
    setMovedTo('')
    if (asset.path !== selected?.path) setSelected({ path: asset.path, id: nextId.current++ })
  }

  function turnTo(start: number) {
    justMoved.current = undefined
    setMovedTo('')
    setOffset(start)
  }

  const title = search === undefined ? 'Files' : 'Search results'
  const open = page?.items.find((asset) => asset.path === selected?.path)

  /** The name, which opens the file, and what there is to say about it. */
  const nameOf = (asset: Asset) => (
    <>
      <button
        type="button"
        ref={asset === open ? openButton : undefined}
        aria-current={asset === open || undefined}
      >
        {asset.name}
      </button>
      {asset.protectedBy && <small className="protected">Protected</small>}
      {asset.foundIn.length > 0 && <small className="found-in">Found in {asset.foundIn.join(', ')}</small>}
    </>
  )

  const selectPage = (items: Asset[]) => (
    <SelectBox label="Select all files on this page" items={items.map(asItem)} selection={selection} />
  )

  const source = (asset: Asset) => dragging.source(asItem(asset), can(asset, 'edit') && !asset.protectedBy)

  const table = (items: Asset[]) => (
    <table>
      <caption>{title}</caption>
      <thead>
        <tr>
          {/* Named, so that a row is not read out with its file name twice. */}
          <th scope="col" aria-label="Select">
            {selectPage(items)}
          </th>
          <th scope="col">Preview</th>
          <th scope="col">Name</th>
          {everywhere && <th scope="col">Folder</th>}
          <th scope="col">Type</th>
          <th scope="col">Size</th>
        </tr>
      </thead>
      <tbody>
        {items.map((asset) => (
          // The row is a larger target for the mouse. The name is the button for everyone.
          <tr key={asset.path} className="file" onClick={() => show(asset)} {...source(asset)}>
            <td aria-label="Select" onClick={(event) => event.stopPropagation()}>
              <SelectBox label={`Select ${asset.name}`} items={[asItem(asset)]} selection={selection} />
            </td>
            <td>
              <Preview asset={asset} />
            </td>
            <td>{nameOf(asset)}</td>
            {everywhere && <td>{parentOf(asset.path)}</td>}
            <td>{asset.mimeType}</td>
            <td>{readableSize(asset.size)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )

  const grid = (items: Asset[]) => (
    <>
      <label>{selectPage(items)} Select all</label>
      <ul className="grid" aria-label={title}>
        {items.map((asset) => (
          // As with a row, all of it opens the file but the checkbox.
          <li key={asset.path} className="file" onClick={() => show(asset)} {...source(asset)}>
            <span className="tick" onClick={(event) => event.stopPropagation()}>
              <SelectBox label={`Select ${asset.name}`} items={[asItem(asset)]} selection={selection} />
            </span>
            <span className="picture">
              <Preview asset={asset} />
              {asset.thumbnail === 'none' && (
                <span className="extension" aria-hidden="true">
                  {/\.([^.]{1,5})$/.exec(asset.name)?.[1].toUpperCase()}
                </span>
              )}
            </span>
            <div>{nameOf(asset)}</div>
            {everywhere && <small>{parentOf(asset.path)}</small>}
            <small>
              <span>{asset.mimeType}</span> <span>{readableSize(asset.size)}</span>
            </small>
          </li>
        ))}
      </ul>
    </>
  )

  function contents() {
    if (!page) return failed ? <p role="alert">Cannot load files</p> : <p>Loading files…</p>
    if (page.total === 0) {
      return (
        <>
          <p>{search === undefined ? 'No files yet' : 'No files match'}</p>
          {notice}
        </>
      )
    }

    const last = offset + page.items.length
    return (
      <>
        {view === 'grid' ? grid(page.items) : table(page.items)}
        {page.total > PAGE_SIZE && (
          <nav aria-label="File pages">
            <button type="button" disabled={offset === 0} onClick={() => turnTo(offset - PAGE_SIZE)}>
              Previous page
            </button>{' '}
            <span>
              {offset + 1}–{last} of {page.total}
            </span>{' '}
            <button type="button" disabled={last >= page.total} onClick={() => turnTo(offset + PAGE_SIZE)}>
              Next page
            </button>
          </nav>
        )}
        {notice}
      </>
    )
  }

  return (
    <>
      <section aria-label="File list" className="panel files">
        <div className="files-top">
          <h2>{title}</h2>
          <div role="group" aria-label="View" className="views">
            <button type="button" aria-pressed={view === 'list'} onClick={() => onView('list')}>
              List
            </button>
            <button type="button" aria-pressed={view === 'grid'} onClick={() => onView('grid')}>
              Grid
            </button>
          </div>
        </div>
        {failed && page && <p role="alert">Cannot refresh the files</p>}
        {page?.folders && page.folders.length > 0 && (
          <FoundFolders folders={page.folders} onOpenFolder={onOpenFolder} />
        )}
        {contents()}
      </section>
      {open && selected && (
        <AssetDetails
          key={selected.id}
          asset={open}
          version={version}
          owner={owner}
          onOpenFolder={onOpenFolder}
          onSaved={showSaved}
          onDeleted={(trashed) => {
            onTrashed([trashed])
            selection.drop(open.path)
            setSelected(undefined)
            setCheck((current) => current + 1)
          }}
          onMoved={(moved) => showMoved(open.path, moved)}
          onClose={() => {
            // The button that has the focus goes, so give it back to the file.
            openButton.current?.focus()
            setSelected(undefined)
          }}
        />
      )}
    </>
  )
}

type FoundProps = { folders: FoundFolder[]; onOpenFolder: (path: string) => void }

function FoundFolders({ folders, onOpenFolder }: FoundProps) {
  return (
    <ul aria-label="Folders found">
      {folders.map(({ path, foundIn }) => (
        <li key={path}>
          <span>
            <button type="button" onClick={() => onOpenFolder(path)}>
              {path === '/' ? 'All assets' : path}
            </button>{' '}
            <small>Found in {foundIn.join(', ')}</small>
          </span>
        </li>
      ))}
    </ul>
  )
}

function Preview({ asset }: { asset: Asset }) {
  if (asset.thumbnail === 'pending') return 'Making thumbnail…'
  if (asset.thumbnail === 'failed') return 'No preview'
  if (asset.thumbnail === 'ready') {
    // Not dragged by itself, but with the file.
    return <img draggable={false} src={thumbnailUrl(asset.path, asset.modified)} alt={`Thumbnail of ${asset.name}`} />
  }
  return null
}

export default AssetList
