import { useEffect, useState } from 'react'
import { listAssets, type AssetPage } from './api.ts'

const PAGE_SIZE = 20

type Listing = { offset: number; page?: AssetPage; failed?: boolean }

/** The files of one folder. A change of version loads them again. */
function AssetList({ folder, version }: { folder: string; version: number }) {
  const [offset, setOffset] = useState(0)
  const [listing, setListing] = useState<Listing>({ offset: 0 })

  useEffect(() => {
    const controller = new AbortController()
    listAssets(folder, offset, PAGE_SIZE, controller.signal)
      .then((page) => setListing({ offset, page }))
      .catch(() => {
        if (!controller.signal.aborted) setListing({ offset, failed: true })
      })
    return () => controller.abort()
  }, [folder, offset, version])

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
            <th scope="col">Name</th>
            <th scope="col">Type</th>
            <th scope="col">Size</th>
          </tr>
        </thead>
        <tbody>
          {page.items.map((asset) => (
            <tr key={asset.path}>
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

function readableSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export default AssetList
