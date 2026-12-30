import { useEffect, useState } from 'react'
import DeleteButton from './DeleteButton.tsx'
import { can, deleteForever, emptyTrash, listTrash, restore, type TrashItem } from './api.ts'
import { parentOf } from './paths.ts'

type Props = {
  /** A change means that something may have left the trash, such as by an undo. */
  changes: number
  onRestored: () => void
  onClose: () => void
}

/** What was deleted, to put back or to delete for good. */
function Trash({ changes, onRestored, onClose }: Props) {
  const [items, setItems] = useState<TrashItem[]>()
  const [failed, setFailed] = useState(false)
  const [version, setVersion] = useState(0)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [restoring, setRestoring] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    listTrash(controller.signal)
      .then((found) => {
        setItems(found)
        setFailed(false)
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true)
      })
    return () => controller.abort()
  }, [version, changes])

  const reload = () => setVersion((current) => current + 1)

  async function putBack(item: TrashItem) {
    setRestoring(true)
    setError('')
    setNotice('')
    try {
      const { path, left } = await restore(item.id)
      onRestored()
      if (left.length > 0) {
        setNotice(`${item.name} was restored, except for these, whose names are taken: ${left.join(', ')}`)
      } else if (path !== item.path) {
        setNotice(`Restored as ${path}, as its name was taken`)
      }
    } catch (failure) {
      setError(`${item.name}: ${(failure as Error).message}`)
    } finally {
      setRestoring(false)
      reload()
    }
  }

  return (
    <section aria-label="Trash">
      <button type="button" onClick={onClose}>
        Back to files
      </button>
      <section aria-label="Trash list" className="panel">
        <h2>Trash</h2>
        {error && <p role="alert">{error}</p>}
        <p aria-live="polite">{notice}</p>
        {failed ? (
          <p role="alert">Cannot load the trash</p>
        ) : !items ? (
          <p>Loading the trash…</p>
        ) : items.length === 0 ? (
          <p>The trash is empty</p>
        ) : (
          <>
            {items.some((item) => can(item, 'delete')) && (
              <DeleteButton
                label="Empty trash"
                question={{
                  title: 'Delete everything in the trash forever?',
                  more: 'This cannot be undone.',
                  yes: 'Empty trash',
                }}
                onDelete={async () => {
                  await emptyTrash()
                  reload()
                }}
              />
            )}
            <table>
              <caption>Trash</caption>
              <thead>
                <tr>
                  <th scope="col">Name</th>
                  <th scope="col">Kind</th>
                  <th scope="col">Was in</th>
                  <th scope="col">Deleted</th>
                  <th scope="col">By</th>
                  <th scope="col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.id}>
                    <td>{item.name}</td>
                    <td className="kind">{item.kind === 'folder' ? 'Folder' : 'File'}</td>
                    <td>{parentOf(item.path)}</td>
                    <td>{new Date(item.deleted).toLocaleString()}</td>
                    <td>{item.deletedBy ?? 'Unknown'}</td>
                    {/* Named, so that the cell is not read out as both of its buttons. */}
                    <td aria-label="Actions" className="actions">
                      {can(item, 'edit') && (
                        <button
                          type="button"
                          aria-label={`Restore ${item.name}`}
                          disabled={restoring}
                          onClick={() => putBack(item)}
                        >
                          Restore
                        </button>
                      )}{' '}
                      {can(item, 'delete') && (
                        <DeleteButton
                          label="Delete forever"
                          name={`Delete ${item.name} forever`}
                          question={{
                            title: `Delete "${item.name}" forever?`,
                            more: 'This cannot be undone.',
                            yes: 'Delete forever',
                          }}
                          onDelete={async () => {
                            await deleteForever(item.id)
                            reload()
                          }}
                        />
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </section>
    </section>
  )
}

export default Trash
