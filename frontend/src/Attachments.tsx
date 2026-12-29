import { useRef, useState, type ChangeEvent, type SubmitEvent } from 'react'
import DeleteButton from './DeleteButton.tsx'
import { deleteAttachment, readAttachment, saveAttachment, type Attachment, type Owner } from './api.ts'
import { readableSize } from './sizes.ts'

/** What is being edited. One that is not saved yet is new. */
type Draft = { isNew: boolean; name: string; text: string }

type Props = {
  label: string
  /** Shown above the list, when nothing else says what it is. */
  heading?: string
  help?: string
  owner: Owner
  attachments: Attachment[]
  /** They can be read, but not changed. */
  readOnly: boolean
  onChanged: (attachments: Attachment[]) => void
}

/** The text documents that belong to a file or folder, such as rules for an agent. */
function Attachments({ label, heading, help, owner, attachments, readOnly, onChanged }: Props) {
  const [draft, setDraft] = useState<Draft>()
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  // The editor takes the focus with it when it closes, so it goes to the first button.
  const [returned, setReturned] = useState(false)
  // Only the attachment asked for last is opened.
  const latest = useRef('')

  function edit(next: Draft) {
    latest.current = ''
    setError('')
    setNotice('')
    setDraft(next)
  }

  function finish(message: string) {
    setDraft(undefined)
    setReturned(true)
    setNotice(message)
  }

  async function open(name: string) {
    latest.current = name
    setError('')
    try {
      const text = await readAttachment(owner, name)
      if (latest.current === name) edit({ isNew: false, name, text })
    } catch (failure) {
      if (latest.current === name) setError((failure as Error).message)
    }
  }

  return (
    <section aria-label={label} className="attachments">
      {heading && <h4>{heading}</h4>}
      {help && (
        <p>
          <small>{help}</small>
        </p>
      )}
      {draft ? (
        <Editor
          owner={owner}
          draft={draft}
          readOnly={readOnly}
          onSaved={(saved, name) => {
            finish(`Saved ${name}`)
            onChanged(saved)
          }}
          onDeleted={() => {
            finish(`Deleted ${draft.name}`)
            onChanged(attachments.filter(({ name }) => name !== draft.name))
          }}
          onCancel={() => finish('')}
        />
      ) : (
        <>
          {attachments.length === 0 ? (
            <p>Nothing attached yet</p>
          ) : (
            <ul>
              {attachments.map(({ name, size }) => (
                <li key={name}>
                  <button type="button" onClick={() => open(name)}>
                    {name}
                  </button>
                  <small>{readableSize(size)}</small>
                </li>
              ))}
            </ul>
          )}
          {!readOnly && (
            <button
              type="button"
              autoFocus={returned}
              onClick={() => edit({ isNew: true, name: '', text: '' })}
            >
              Add attachment
            </button>
          )}
          {error && <p role="alert">{error}</p>}
        </>
      )}
      <p aria-live="polite">{notice}</p>
    </section>
  )
}

type EditorProps = {
  owner: Owner
  draft: Draft
  readOnly: boolean
  onSaved: (attachments: Attachment[], name: string) => void
  onDeleted: () => void
  onCancel: () => void
}

function Editor({ owner, draft, readOnly, onSaved, onDeleted, onCancel }: EditorProps) {
  const { isNew } = draft
  const [name, setName] = useState(draft.name)
  const [text, setText] = useState(draft.text)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  async function submit(event: SubmitEvent) {
    event.preventDefault()
    setSaving(true)
    setError('')
    try {
      onSaved(await saveAttachment(owner, name, text, isNew), name)
    } catch (failure) {
      setError((failure as Error).message)
      setSaving(false)
    }
  }

  async function load(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file) return
    setError('')
    try {
      // Anything that is not text is refused, rather than filled with odd characters.
      setText(new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer()))
      setName((current) => current || file.name)
    } catch {
      setError(`${file.name} is not a text file`)
    }
  }

  return (
    <>
      <form aria-label={isNew ? 'New attachment' : `Attachment ${name}`} onSubmit={submit}>
        <p>
          <label>
            Attachment name{' '}
            <input
              value={name}
              readOnly={readOnly || !isNew}
              autoFocus={isNew}
              aria-describedby="attachment-help"
              onChange={(event) => setName(event.target.value)}
            />
          </label>{' '}
          <small id="attachment-help">For example agent-rules.md or licence.json</small>
        </p>
        <p>
          <label>
            Text{' '}
            <textarea
              rows={10}
              value={text}
              readOnly={readOnly}
              autoFocus={!isNew}
              onChange={(event) => setText(event.target.value)}
            />
          </label>
        </p>
        {!readOnly && (
          <>
            <p>
              <label>
                Load from a text file <input type="file" onChange={load} />
              </label>
            </p>
            <button type="submit" className="main" disabled={saving}>
              Save attachment
            </button>{' '}
          </>
        )}
        <button type="button" onClick={onCancel}>
          {readOnly ? 'Close attachment' : 'Cancel'}
        </button>
        {error && <p role="alert">{error}</p>}
      </form>
      {!isNew && !readOnly && (
        <DeleteButton
          label="Delete attachment"
          question={`Delete the attachment "${name}" forever? This cannot be undone.`}
          onDelete={async () => {
            await deleteAttachment(owner, name)
            onDeleted()
          }}
        />
      )}
    </>
  )
}

export default Attachments
