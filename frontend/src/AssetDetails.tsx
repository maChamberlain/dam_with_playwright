import { useEffect, useRef, useState, type ReactNode, type SubmitEvent } from 'react'
import { Tab, TabList, TabPanel, Tabs } from 'react-aria-components'
import { can, contentUrl, deleteAsset, moveAsset, protectAsset, saveMetadata, thumbnailUrl, type Asset } from './api.ts'
import Attachments from './Attachments.tsx'
import FromFolders from './FromFolders.tsx'
import DeleteButton from './DeleteButton.tsx'
import FormDialog from './FormDialog.tsx'
import MoveForm from './MoveForm.tsx'
import Permissions from './Permissions.tsx'
import Protection from './Protection.tsx'
import ReplaceForm from './ReplaceForm.tsx'
import { parentOf } from './paths.ts'
import { readableSize } from './sizes.ts'
import type { Trashed } from './undo.ts'

type Props = {
  asset: Asset
  /** A change means that something may have been attached to a folder. */
  version: number
  /** Owners also see who may do what. */
  owner: boolean
  onOpenFolder: (path: string) => void
  onSaved: (updated: Asset) => void
  onDeleted: (trashed: Trashed) => void
  onMoved: (moved: Asset) => void
  onClose: () => void
}

/** A panel with everything about one file. It can be described, downloaded, moved and deleted here. */
function AssetDetails({ asset, version, owner, onOpenFolder, onSaved, onDeleted, onMoved, onClose }: Props) {
  // Kept here, so reloading the list does not overwrite what is being typed.
  const [title, setTitle] = useState(asset.title)
  const [description, setDescription] = useState(asset.description)
  const [tags, setTags] = useState(asset.tags.join(', '))
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [replaced, setReplaced] = useState(false)

  const free = !asset.protectedBy
  const editable = free && can(asset, 'edit')
  // Not for someone who can neither see nor change anything there.
  const hasAccess = owner || !free || can(asset, 'protect')

  const panel = useRef<HTMLElement>(null)
  useEffect(() => {
    // On a narrow window the panel is below the list, so opening it would otherwise go unseen.
    const top = panel.current!.getBoundingClientRect().top
    if (top < 0 || top > window.innerHeight * 0.75) panel.current!.scrollIntoView({ block: 'start' })
  }, [])

  function edit(set: (value: string) => void) {
    return (event: { target: { value: string } }) => {
      set(event.target.value)
      setSaved(false)
    }
  }

  async function submit(event: SubmitEvent) {
    event.preventDefault()
    setSaving(true)
    setSaved(false)
    setError('')
    try {
      const updated = await saveMetadata(asset.path, {
        title,
        description,
        tags: tags.split(',').map((tag) => tag.trim()).filter(Boolean),
      })
      // Show what was stored, which the server may have tidied.
      setTitle(updated.title)
      setDescription(updated.description)
      setTags(updated.tags.join(', '))
      setSaved(true)
      onSaved(updated)
    } catch (failure) {
      setError((failure as Error).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <aside ref={panel} aria-label="File details" className="panel details">
      <div className="details-top">
        <h2>Details</h2>
        <button type="button" onClick={onClose}>
          Close
        </button>
      </div>
      <h3>{asset.name}</h3>
      {/* The reason why there is nothing to change it with. More is under Access. */}
      {asset.protectedBy && <small className="protected">Protected</small>}
      {asset.thumbnail === 'ready' && (
        <>
          {/* The list describes the same picture, so it is only decoration here. */}
          <img src={thumbnailUrl(asset.path, asset.modified)} alt="" />
          {/* Only images that could be read get a thumbnail, so these can be shown. */}
          <a href={contentUrl(asset.path, true, asset.modified)} target="_blank" rel="noreferrer">
            Open full size
          </a>
        </>
      )}
      <div className="actions">
        <a className="button" href={contentUrl(asset.path)} download>
          Download
        </a>
        {editable && (
          <>
            <FormDialog label="Rename or move file" onOpen={() => setReplaced(false)}>
              {(dialog) => (
                <MoveForm
                  path={asset.path}
                  nameLabel="File name"
                  folderLabel="In folder"
                  button="Rename or move file"
                  dialog={dialog}
                  onMove={async (destination) => onMoved(await moveAsset(asset.path, destination))}
                />
              )}
            </FormDialog>
            <FormDialog label="Replace contents" onOpen={() => setReplaced(false)}>
              {(dialog) => (
                <ReplaceForm
                  asset={asset}
                  dialog={dialog}
                  onReplaced={(updated) => {
                    setReplaced(true)
                    onSaved(updated)
                  }}
                />
              )}
            </FormDialog>
            <DeleteButton
              label="Delete file"
              question={{ title: `Move "${asset.name}" to the trash?`, yes: 'Move to trash' }}
              onDelete={async () => {
                const { id } = await deleteAsset(asset.path)
                onDeleted({ id, path: asset.path })
              }}
            />
          </>
        )}
      </div>
      <p aria-live="polite">{replaced && 'Contents replaced'}</p>
      <Tabs>
        <TabList aria-label="Details" className="tabs">
          <Tab id="info">Info</Tab>
          <Tab id="attachments">Attachments</Tab>
          {hasAccess && <Tab id="access">Access</Tab>}
        </TabList>
        <Panel id="info">
          <dl>
            <dt>Folder</dt>
            <dd>{parentOf(asset.path)}</dd>
            <dt>Type</dt>
            <dd>{asset.mimeType}</dd>
            <dt>Size</dt>
            <dd>{readableSize(asset.size)}</dd>
            {asset.uploadedBy && (
              <>
                <dt>Uploaded by</dt>
                <dd>{asset.uploadedBy}</dd>
              </>
            )}
            {asset.changedBy && asset.changed && (
              <>
                <dt>Last change</dt>
                <dd>
                  {asset.changedBy}, {new Date(asset.changed).toLocaleString()}
                </dd>
              </>
            )}
          </dl>
          <form aria-label={`Details of ${asset.name}`} onSubmit={submit}>
            <p>
              <label>
                Title <input value={title} readOnly={!editable} maxLength={200} onChange={edit(setTitle)} />
              </label>
            </p>
            <p>
              <label>
                Description{' '}
                <textarea value={description} readOnly={!editable} maxLength={2000} onChange={edit(setDescription)} />
              </label>
            </p>
            <p>
              <label>
                Tags <input value={tags} readOnly={!editable} onChange={edit(setTags)} aria-describedby="tags-help" />
              </label>{' '}
              <small id="tags-help">Separate tags with commas</small>
            </p>
            {editable && (
              <button type="submit" className="main" disabled={saving}>
                Save
              </button>
            )}
            <p aria-live="polite">{saved && 'Saved'}</p>
            {error && <p role="alert">{error}</p>}
          </form>
        </Panel>
        <Panel id="attachments">
          <Attachments
            readOnly={!free || !can(asset, 'attach')}
            label="Attachments"
            owner={{ kind: 'file', path: asset.path }}
            attachments={asset.attachments}
            onChanged={(attachments) => onSaved({ ...asset, attachments })}
          />
          <FromFolders path={asset.path} version={version} onOpenFolder={onOpenFolder} />
        </Panel>
        {hasAccess && (
          <Panel id="access">
            <Protection
              label="Protect file"
              path={asset.path}
              protectedBy={asset.protectedBy}
              allowed={can(asset, 'protect')}
              onSet={async (on) => onSaved(await protectAsset(asset.path, on))}
            />
            {owner && <Permissions key={`permissions:${asset.path}`} path={asset.path} />}
          </Panel>
        )}
      </Tabs>
    </aside>
  )
}

/** What one tab shows. Hidden rather than removed, so that what is being typed there stays. */
function Panel({ id, children }: { id: string; children: ReactNode }) {
  return (
    <TabPanel id={id} shouldForceMount style={({ isInert }) => (isInert ? { display: 'none' } : {})}>
      {children}
    </TabPanel>
  )
}

export default AssetDetails
