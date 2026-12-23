import { useState, type SubmitEvent } from 'react'
import { contentUrl, deleteAsset, moveAsset, saveMetadata, type Asset } from './api.ts'
import DeleteButton from './DeleteButton.tsx'
import MoveForm from './MoveForm.tsx'

type Props = {
  asset: Asset
  onSaved: (updated: Asset) => void
  onDeleted: () => void
  onMoved: (moved: Asset) => void
  onClose: () => void
}

/** Shows and edits one file's title, description and tags, and can move or delete the file. */
function AssetDetails({ asset, onSaved, onDeleted, onMoved, onClose }: Props) {
  // Kept here, so reloading the list does not overwrite what is being typed.
  const [title, setTitle] = useState(asset.title)
  const [description, setDescription] = useState(asset.description)
  const [tags, setTags] = useState(asset.tags.join(', '))
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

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
    <>
      <form aria-label={`Details of ${asset.name}`} onSubmit={submit}>
        <h2>{asset.name}</h2>
        <p>
          <a href={contentUrl(asset.path)} download>
            Download
          </a>
          {/* Only images that could be read get a thumbnail, so these can be shown. */}
          {asset.thumbnail === 'ready' && (
            <>
              {' '}
              <a href={contentUrl(asset.path, true)} target="_blank" rel="noreferrer">
                Open full size
              </a>
            </>
          )}
        </p>
        <p>
          <label>
            Title <input value={title} maxLength={200} onChange={edit(setTitle)} />
          </label>
        </p>
        <p>
          <label>
            Description <textarea value={description} maxLength={2000} onChange={edit(setDescription)} />
          </label>
        </p>
        <p>
          <label>
            Tags <input value={tags} onChange={edit(setTags)} aria-describedby="tags-help" />
          </label>{' '}
          <small id="tags-help">Separate tags with commas</small>
        </p>
        <button type="submit" disabled={saving}>
          Save
        </button>{' '}
        <button type="button" onClick={onClose}>
          Close
        </button>
        <p aria-live="polite">{saved && 'Saved'}</p>
        {error && <p role="alert">{error}</p>}
        <p>
          <DeleteButton
            label="Delete file"
            question={`Delete "${asset.name}"? This cannot be undone.`}
            onDelete={async () => {
              await deleteAsset(asset.path)
              onDeleted()
            }}
          />
        </p>
      </form>
      <MoveForm
        path={asset.path}
        nameLabel="File name"
        folderLabel="In folder"
        button="Rename or move file"
        onMove={async (destination) => onMoved(await moveAsset(asset.path, destination))}
      />
    </>
  )
}

export default AssetDetails
