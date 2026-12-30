import { Fragment, useCallback, useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import AssetList from './AssetList.tsx'
import DeleteButton from './DeleteButton.tsx'
import FolderAttachments from './FolderAttachments.tsx'
import FolderSettings from './FolderSettings.tsx'
import FolderTree from './FolderTree.tsx'
import MessageBar from './MessageBar.tsx'
import MoveForm from './MoveForm.tsx'
import NewFolder from './NewFolder.tsx'
import Permissions from './Permissions.tsx'
import Protection from './Protection.tsx'
import SearchForm from './SearchForm.tsx'
import SelectionBar from './SelectionBar.tsx'
import Trash from './Trash.tsx'
import UploadButton from './UploadButton.tsx'
import UploadReport from './UploadReport.tsx'
import {
  can,
  deleteFolder,
  getFolderState,
  moveFolder,
  protectFolder,
  type FolderState,
} from './api.ts'
import { useDragging, useMoves } from './moving.ts'
import { isInside, nameOf, parentOf } from './paths.ts'
import { useSelection } from './selection.ts'
import { useUndo } from './undo.ts'
import { useFileDrop, useUploads } from './uploads.ts'
import { useView } from './view.ts'

/** A folder and those it is in, but not All assets. */
const wayTo = (path: string) =>
  path.split('/').flatMap((name, index, names) => (name ? [names.slice(0, index + 1).join('/')] : []))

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
  const [known, setKnown] = useState<{ path: string } & FolderState>()
  const [changes, setChanges] = useState(0)
  const version = changes + visit
  // While this is set, and the trash is not open, the search results replace the open folder.
  const [search, setSearch] = useState<string>()
  const [inTrash, setInTrash] = useState(false)
  // The folder that was opened for its attachments. The count makes opening the same one again work.
  const [opened, setOpened] = useState({ path: '', count: 0 })

  // The folders that show what is in them. Opening one shows it too, however it was opened.
  const [expanded, setExpanded] = useState({ path, folders: new Set<string>() })
  if (expanded.path !== path) setExpanded({ path, folders: new Set([...expanded.folders, ...wayTo(path)]) })

  function expand(folder: string, on: boolean) {
    setExpanded((current) => {
      const folders = new Set(current.folders)
      if (on) folders.add(folder)
      else folders.delete(folder)
      return { ...current, folders }
    })
  }

  useEffect(() => {
    // Aborting stops a slow response for a previous folder from replacing this one.
    const controller = new AbortController()
    getFolderState(path, controller.signal)
      .then((state) => setKnown({ path, ...state }))
      // Without an answer everything is offered, and the server refuses what is not possible.
      .catch(() => {})
    return () => controller.abort()
  }, [path, version])

  const reload = useCallback(() => setChanges((current) => current + 1), [])

  /** Shows a folder, also from the search results or the trash. */
  function openFolder(folder: string) {
    setSearch(undefined)
    setInTrash(false)
    setPath(folder)
    // Also if it was open already.
    for (const each of wayTo(folder)) expand(each, true)
    // Its settings are open only when that was asked for.
    if (folder !== path) setOpened(({ count }) => ({ path: '', count }))
  }

  function openAttachments(folder: string) {
    openFolder(folder)
    setOpened(({ count }) => ({ path: folder, count: count + 1 }))
  }

  const state = known?.path === path ? known : undefined
  const free = !state?.protectedBy
  const editable = free && can(state, 'edit')
  // Otherwise the search results or the trash are in its place.
  const browsing = search === undefined && !inTrash
  const inFolder = path !== '/'
  const title = useRef<HTMLSpanElement>(null)
  const segments = path.split('/').filter(Boolean)
  // Held here so that the report of an upload outlasts a look at another folder or a search.
  const uploads = useUploads(reload)
  const place = inTrash ? 'trash' : search === undefined ? `folder:${path}` : `search:${search}`
  // Held here so that it can still be undone after a look at another folder.
  const { message, show, trashed, undo, dismiss } = useUndo(reload)
  const selection = useSelection(place, (items) => {
    trashed(items)
    // The open folder may have gone too, as the tree also has the folders it is in.
    setPath((current) => {
      const gone = items.find((item) => item.path === current || isInside(current, item.path))
      return gone ? parentOf(gone.path) : current
    })
    reload()
  })
  const moveTo = useMoves({
    show,
    onMoved: (from, to) => {
      const now = (each: string) => (each === from || isInside(each, from) ? to + each.slice(from.length) : each)
      selection.drop(from)
      // The open folder stays open where it is now, and the tree as it was.
      setPath(now)
      setExpanded((current) => ({ ...current, folders: new Set([...current.folders].map(now)) }))
    },
    onDone: reload,
  })
  const dragging = useDragging({
    selected: selection.items,
    onDrop: moveTo,
    onLinger: (folder) => expand(folder, true),
  })
  // Held here so that it stays the same from folder to folder.
  const [view, setView] = useView()
  // Search results and the trash are not folders, so files dropped on them have nowhere to go.
  useFileDrop(active && browsing && editable ? (reading) => uploads.uploadDrop(path, reading) : undefined)

  /** What can be done with the open folder itself. */
  const settings = () => (
    <>
      {inFolder && (
        <Protection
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

      {owner && <Permissions path={path} />}

      {can(state, 'view') && (
        <FolderAttachments
          path={path}
          version={version}
          startOpen={opened.path === path}
          readOnly={!free || !can(state, 'attach')}
          onChanged={reload}
        />
      )}

      {inFolder && editable && (
        <MoveForm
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

      {inFolder && editable && (
        <DeleteButton
          label="Delete folder"
          question={{
            title: `Move the folder "${segments.at(-1)}" and everything in it to the trash?`,
            yes: 'Move to trash',
          }}
          onDelete={async () => {
            const { id } = await deleteFolder(path)
            trashed([{ id, path }])
            const parent = parentOf(path)
            // Stay put if the user has already moved somewhere else.
            setPath((current) => (current === path ? parent : current))
            reload()
          }}
        />
      )}
    </>
  )

  return (
    <div className="browser">
      <div className="tools">
        {/* Keyed apart, so that leaving a search empties the box. */}
        <SearchForm
          key={search === undefined ? 'browse' : 'results'}
          searched={search}
          onSearch={(text) => {
            setInTrash(false)
            setSearch(text)
            // Searching for the same text again asks the server again.
            reload()
          }}
          onClear={search === undefined ? undefined : () => setSearch(undefined)}
        />
        {browsing && editable && <UploadButton onUpload={(files) => uploads.upload(path, files)} />}
      </div>

      <div className="side">
        <section aria-label="Folder list" className="panel folders">
          <h2>Folders</h2>
          <FolderTree
            open={browsing ? path : undefined}
            expanded={expanded.folders}
            onExpand={expand}
            onOpen={openFolder}
            dragging={dragging}
            // Ticks belong to the open folder, which is not what is shown during a search or in the trash.
            selection={browsing ? selection : undefined}
            // Opening a folder also shows what others have changed.
            version={`${version}:${path}`}
          />

          {/* Keyed by path so a typed name or error does not follow you to another folder. */}
          {browsing && editable && (
            <NewFolder
              key={path}
              parent={path}
              onCreated={() => {
                // It may have been folded, and the new one would then be out of sight.
                for (const each of wayTo(path)) expand(each, true)
                reload()
              }}
            />
          )}
        </section>

        <button
          type="button"
          className="open-trash"
          aria-current={inTrash ? 'page' : undefined}
          onClick={() => {
            setSearch(undefined)
            setInTrash(true)
          }}
        >
          <svg aria-hidden="true" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.6">
            <path
              d="M3 5h12M7 5V3h4v2M4.500 5l.7 10h7.600l.7-10M7.500 8v4M10.500 8v4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          Trash
        </button>
      </div>

      {inTrash ? (
        <Trash changes={version} onRestored={reload} onClose={() => setInTrash(false)} />
      ) : search !== undefined ? (
        <section aria-label="Search" className="content">
          <SelectionBar selection={selection} />
          <div className="panels">
            <AssetList
              key={`search:${search}`}
              search={search}
              version={version}
              selection={selection}
              view={view}
              onView={setView}
              dragging={dragging}
              owner={owner}
              onTrashed={trashed}
              onOpenFolder={openAttachments}
            />
          </div>
        </section>
      ) : (
        <section aria-label="Folders" className="content">
          <div className="place">
            <nav aria-label="Breadcrumb">
              <h2 className="unseen">Location</h2>
              {['/', ...wayTo(path)].map((step) => {
                const name = step === '/' ? 'All assets' : nameOf(step)
                // The open folder is a title, as it leads nowhere.
                if (step === path) {
                  return (
                    <span
                      key={step}
                      ref={title}
                      className="open-folder"
                      aria-current="page"
                      tabIndex={-1}
                      {...dragging.target(step, editable)}
                    >
                      {name}
                    </span>
                  )
                }
                return (
                  <Fragment key={step}>
                    <button
                      type="button"
                      // What may be done there is not known here, so the server has the last word.
                      {...dragging.target(step, true)}
                      onClick={() => {
                        // This button becomes the title, and would take the focus with it.
                        flushSync(() => openFolder(step))
                        title.current?.focus()
                      }}
                    >
                      {name}
                    </button>
                    <svg aria-hidden="true" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M7 4l5 5-5 5" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </Fragment>
                )
              })}
            </nav>
            {state?.protectedBy && <small className="protected">Protected</small>}
            {/* Someone who may not view it has nothing to set, and nothing to see. */}
            {(owner || can(state, 'view')) && (
              <FolderSettings
                key={`${path}:${opened.path === path ? opened.count : ''}`}
                startOpen={opened.path === path}
              >
                {settings()}
              </FolderSettings>
            )}
          </div>

          <UploadReport
            results={uploads.results.filter((result) => result.folder === path)}
            progress={uploads.progress}
            onRetry={(files) => uploads.upload(path, files)}
          />
          <SelectionBar selection={selection} />

          <div className="panels">
            {/* Keyed by path so each folder opens at its first page. */}
            <AssetList
              key={`files:${path}`}
              folder={path}
              version={version}
              selection={selection}
              view={view}
              onView={setView}
              dragging={dragging}
              owner={owner}
              onTrashed={trashed}
              onOpenFolder={openAttachments}
            />
          </div>
        </section>
      )}

      {message && <MessageBar message={message} onUndo={undo} onDismiss={dismiss} />}
    </div>
  )
}

export default FolderBrowser
