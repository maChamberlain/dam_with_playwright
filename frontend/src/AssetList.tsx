import { useEffect, useState } from 'react'
import AssetDetails from './AssetDetails.tsx'
import { listAssets, searchAssets, thumbnailUrl, type Asset, type AssetPage } from './api.ts'
import { parentOf } from './paths.ts'
import SelectBox from './SelectBox.tsx'
import type { Item, Selection } from './selection.ts'

const PAGE_SIZE = 20
const RECHECK_MS = 1000

type Listing = { offset: number; page?: AssetPage; failed?: boolean }

type Props = ({ folder: string; search?: never } | { search: string; folder?: never }) & {
  version: number
  selection: Selection
}

const asItem = ({ name, path }: Asset): Item => ({ kind: 'file', name, path })

/** The files of one folder (of every folder, for the top one), or those a search finds. A change of version loads them again. */
function AssetList({ folder, search, version, selection }: Props) {
  // Files from several folders are listed, so each one says where it is.
  const everywhere = search !== undefined || folder === '/'
  const [offset, setOffset] = useState(0)
  const [listing, setListing] = useState<Listing>({ offset: 0 })

  const [check, setCheck] = useState(0)
  const [selected, setSelected] = useState<string>()
  const [movedTo, setMovedTo] = useState('')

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
        else setListing({ offset, page })
      })
      .catch(() => {
        if (!controller.signal.aborted) setListing({ offset, failed: true })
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
    setSelected(stayed ? moved.path : undefined)
    if (stayed) {
      setListing((current) => {
        if (!current.page) return current
        const items = current.page.items.map((asset) => (asset.path === from ? moved : asset))
        return { ...current, page: { ...current.page, items } }
      })
    }
    setCheck((current) => current + 1)
  }

  const notice = <p aria-live="polite">{movedTo && `Moved to ${movedTo}`}</p>

  if (failed) return <p role="alert">Cannot load files</p>
  if (!page) return <p>Loading files…</p>
  if (page.total === 0) {
    return (
      <>
        <p>{search === undefined ? 'No files yet' : 'No files match'}</p>
        {notice}
      </>
    )
  }

  const last = offset + page.items.length
  const open = page.items.find((asset) => asset.path === selected)
  return (
    <>
      <table>
        <caption>{search === undefined ? 'Files' : 'Search results'}</caption>
        <thead>
          <tr>
            {/* Named, so that a row is not read out with its file name twice. */}
            <th scope="col" aria-label="Select">
              <SelectBox
                label="Select all files on this page"
                items={page.items.map(asItem)}
                selection={selection}
              />
            </th>
            <th scope="col">Preview</th>
            <th scope="col">Name</th>
            {everywhere && <th scope="col">Folder</th>}
            <th scope="col">Type</th>
            <th scope="col">Size</th>
          </tr>
        </thead>
        <tbody>
          {page.items.map((asset) => (
            <tr key={asset.path}>
              <td aria-label="Select">
                <SelectBox label={`Select ${asset.name}`} items={[asItem(asset)]} selection={selection} />
              </td>
              <td>
                <Preview asset={asset} />
              </td>
              <td>
                <button
                  type="button"
                  onClick={() => {
                    setMovedTo('')
                    setSelected(asset.path)
                  }}
                >
                  {asset.name}
                </button>
              </td>
              {everywhere && <td>{parentOf(asset.path)}</td>}
              <td>{asset.mimeType}</td>
              <td>{readableSize(asset.size)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {page.total > PAGE_SIZE && (
        <nav aria-label="File pages">
          <button type="button" disabled={offset === 0} onClick={() => setOffset(offset - PAGE_SIZE)}>
            Previous page
          </button>{' '}
          <span>
            {offset + 1}–{last} of {page.total}
          </span>{' '}
          <button type="button" disabled={last >= page.total} onClick={() => setOffset(offset + PAGE_SIZE)}>
            Next page
          </button>
        </nav>
      )}
      {notice}
      {open && (
        <AssetDetails
          key={open.path}
          asset={open}
          onSaved={showSaved}
          onDeleted={() => {
            selection.drop(open.path)
            setSelected(undefined)
            setCheck((current) => current + 1)
          }}
          onMoved={(moved) => showMoved(open.path, moved)}
          onClose={() => setSelected(undefined)}
        />
      )}
    </>
  )
}

function Preview({ asset }: { asset: Asset }) {
  if (asset.thumbnail === 'pending') return 'Making thumbnail…'
  if (asset.thumbnail === 'failed') return 'No preview'
  if (asset.thumbnail === 'ready') {
    return <img src={thumbnailUrl(asset.path)} alt={`Thumbnail of ${asset.name}`} />
  }
  return null
}

function readableSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export default AssetList
