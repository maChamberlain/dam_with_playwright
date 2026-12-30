import { useEffect, useState } from 'react'
import { can, listFolders, type Folder } from './api.ts'
import type { Dragging } from './moving.ts'
import { asItem } from './selection.ts'
import type { Selection } from './selection.ts'
import SelectBox from './SelectBox.tsx'

type Props = {
  /** The open folder, unless something else is shown. */
  open?: string
  /** The folders that show what is in them. */
  expanded: Set<string>
  onExpand: (path: string, expand: boolean) => void
  onOpen: (path: string) => void
  dragging: Dragging
  /** Without it there is nothing to tick. */
  selection?: Selection
  /** A change loads everything again. */
  version: string
}

/** Scrolls the tree, and not the page, to the open folder if it is out of sight. */
function show(folder: HTMLElement | null) {
  const tree = folder?.closest('.tree')
  if (!folder || !tree) return
  const [at, view] = [folder.getBoundingClientRect(), tree.getBoundingClientRect()]
  if (at.top < view.top || at.bottom > view.bottom) tree.scrollTop += at.top - view.top - view.height / 3
  // With its tick box and arrow, which may be left of what a deeper folder needed.
  const start = folder.parentElement!.getBoundingClientRect().left
  if (start < view.left) tree.scrollLeft += start - view.left - 4
}

/** Every folder, from the top. Each part is loaded when it is shown. */
function FolderTree(props: Props) {
  return <Branch {...props} parent="/" ticked={false} />
}

type BranchProps = Props & {
  parent: string
  /** The folder is ticked, and so is all that is in it. */
  ticked: boolean
}

function Branch({ parent, ticked, ...tree }: BranchProps) {
  const { open, expanded, onExpand, onOpen, dragging, selection, version } = tree
  const [folders, setFolders] = useState<Folder[]>()
  const [failed, setFailed] = useState(false)
  const top = parent === '/'

  useEffect(() => {
    // Aborting stops a slow response from replacing a newer one.
    const controller = new AbortController()
    listFolders(parent, controller.signal)
      .then((found) => {
        setFolders(found)
        setFailed(false)
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true)
      })
    return () => controller.abort()
  }, [parent, version])

  // A folder that was just deleted cannot be loaded again. It goes when the folder above it has loaded.
  if (failed && (top || !folders)) return <p role="alert">Cannot load folders</p>
  if (!folders) return <p>Loading folders…</p>
  if (folders.length === 0) return top ? <p>No folders yet</p> : null

  const list = (
    <ul>
      {folders.map((folder) => {
        const { path, name } = folder
        const changeable = can(folder, 'edit') && !folder.protectedBy
        const inside = ticked || !!selection?.has(path)
        return (
          <li key={path}>
            <div
              className="folder"
              {...dragging.source(asItem(folder), changeable)}
              {...dragging.target(path, changeable)}
            >
              {selection && (
                <SelectBox
                  label={`Select folder ${name}`}
                  items={[asItem(folder)]}
                  selection={selection}
                  covered={ticked}
                />
              )}
              {folder.hasFolders ? (
                <button
                  type="button"
                  className="arrow"
                  aria-label={`Folders in ${name}`}
                  aria-expanded={expanded.has(path)}
                  onClick={() => onExpand(path, !expanded.has(path))}
                >
                  <svg aria-hidden="true" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M7 4l5 5-5 5" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>
              ) : (
                <span className="arrow" />
              )}
              <button
                type="button"
                className="folder-name"
                ref={path === open ? show : undefined}
                aria-current={path === open ? 'page' : undefined}
                onClick={() => onOpen(path)}
              >
                <svg aria-hidden="true" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.6">
                  <path d="M2 14V4h5l2 2h7v8z" strokeLinejoin="round" />
                </svg>
                {name}
              </button>
              {folder.protectedBy && <small className="protected">Protected</small>}
            </div>
            {folder.hasFolders && expanded.has(path) && <Branch {...tree} parent={path} ticked={inside} />}
          </li>
        )
      })}
    </ul>
  )
  if (!top) return list
  return (
    <>
      {selection && (
        <label className="select-all">
          <SelectBox label="Select all folders" items={folders.map(asItem)} selection={selection} />
          Select all
        </label>
      )}
      <div className="tree">{list}</div>
    </>
  )
}

export default FolderTree
