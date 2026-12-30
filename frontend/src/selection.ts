import { useState } from 'react'
import { deleteAsset, deleteFolder, type Folder } from './api.ts'
import { isInside } from './paths.ts'
import type { Trashed } from './undo.ts'

export type Item = { kind: 'folder' | 'file'; path: string; name: string }

export const asItem = ({ name, path }: Folder): Item => ({ kind: 'folder', name, path })

export type Failure = { path: string; reason: string }

export type Selection = {
  items: Item[]
  has: (path: string) => boolean
  /** Selects or unselects these items, leaving the others as they are. A folder takes the folders in it along. */
  set: (items: Item[], selected: boolean) => void
  /** Drops an item that is no longer at this path. */
  drop: (path: string) => void
  clear: () => void
  deleting: boolean
  /** What the last delete could not remove. Shown until cleared, even in another place. */
  failures: Failure[]
  /** Deletes everything selected. What fails stays selected. */
  deleteAll: () => Promise<void>
}

/** What is selected in one place: an open folder or a search. Another place starts with nothing. */
export function useSelection(place: string, onDeleted: (trashed: Trashed[]) => void): Selection {
  const [state, setState] = useState<{ place: string; items: Item[] }>({ place, items: [] })
  const [deleting, setDeleting] = useState(false)
  const [failures, setFailures] = useState<Failure[]>([])
  // Reset rather than hidden, so that coming back does not bring an old selection with it.
  if (state.place !== place) setState({ place, items: [] })
  const items = state.place === place ? state.items : []

  const change = (update: (items: Item[]) => Item[]) =>
    setState((current) => ({ ...current, items: update(current.items) }))
  const drop = (path: string) => change((current) => current.filter((item) => item.path !== path))

  async function deleteAll() {
    setDeleting(true)
    setFailures([])
    const gone: string[] = []
    const trashed: Trashed[] = []
    // Folders first, as a selected file may be inside a selected folder and go with it.
    const folders = items.filter((item) => item.kind === 'folder')
    const files = items.filter((item) => item.kind === 'file')
    for (const { kind, path } of [...folders, ...files]) {
      try {
        if (kind === 'folder') {
          trashed.push({ path, ...(await deleteFolder(path)) })
          gone.push(path)
        } else if (!gone.some((folder) => path.startsWith(`${folder}/`))) {
          trashed.push({ path, ...(await deleteAsset(path)) })
        }
        drop(path)
      } catch (failure) {
        setFailures((earlier) => [...earlier, { path, reason: (failure as Error).message }])
      }
    }
    setDeleting(false)
    onDeleted(trashed)
  }

  return {
    items,
    has: (path) => items.some((item) => item.path === path),
    set: (changed, selected) =>
      change((current) => {
        const others = current.filter(
          (item) =>
            !changed.some(
              ({ kind, path }) =>
                path === item.path || (kind === 'folder' && item.kind === 'folder' && isInside(item.path, path)),
            ),
        )
        return selected ? [...others, ...changed] : others
      }),
    drop,
    clear: () => {
      change(() => [])
      setFailures([])
    },
    deleting,
    failures,
    deleteAll,
  }
}
