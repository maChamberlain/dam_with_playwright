import { useEffect, useState } from 'react'
import { listAssets, thumbnailUrl, type Asset, type AssetPage } from './api.ts'

const PAGE_SIZE = 20
const RECHECK_MS = 1000

type Listing = { offset: number; page?: AssetPage; failed?: boolean }

/** The files of one folder. A change of version loads them again. */
function AssetList({ folder, version }: { folder: string; version: number }) {
  const [offset, setOffset] = useState(0)
  const [listing, setListing] = useState<Listing>({ offset: 0 })

  const [check, setCheck] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    listAssets(folder, offset, PAGE_SIZE, controller.signal)
      .then((page) => setListing({ offset, page }))
      .catch(() => {
        if (!controller.signal.aborted) setListing({ offset, failed: true })
      })
    return () => controller.abort()
  }, [folder, offset, version, check])

  // Thumbnails are made after the upload returns, so ask again while any are still to come.
  useEffect(() => {
    if (!listing.page?.items.some((asset) => asset.thumbnail === 'pending')) return
    const timer = setTimeout(() => setCheck((current) => current + 1), RECHECK_MS)
    return () => clearTimeout(timer)
  }, [listing])

  const { page, failed } = listing.offset === offset ? listing : ({ offset } as Listing)

  if (failed) return <p role="alert">Cannot load files</p>
  if (!page) return <p>Loading files…</p>
  if (page.total === 0) return <p>No files yet</p>

  const last = offset + page.items.length
  return (
    <>
      <table>
        <caption>Files</caption>
        <thead>
          <tr>
            <th scope="col">Preview</th>
            <th scope="col">Name</th>
            <th scope="col">Type</th>
            <th scope="col">Size</th>
          </tr>
        </thead>
        <tbody>
          {page.items.map((asset) => (
            <tr key={asset.path}>
              <td>
                <Preview asset={asset} />
              </td>
              <td>{asset.name}</td>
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
