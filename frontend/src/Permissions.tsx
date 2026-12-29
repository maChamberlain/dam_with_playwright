import { useEffect, useRef, useState } from 'react'
import { listPermissions, removePermission, setPermission, type Permission, type Setting } from './api.ts'

const LABELS: [Permission, string][] = [
  ['view', 'View'],
  ['edit', 'Edit'],
  ['attach', 'Change attachments'],
  ['protect', 'Protect'],
  ['delete', 'Delete for good'],
]

/** An agent can never do these. */
const NOT_FOR_AGENTS: Permission[] = ['protect', 'delete']

/** What everyone but owners may do with a file or folder. Closed at first. */
function Permissions({ path }: { path: string }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="permissions">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
        Permissions
      </button>
      {open && <Settings path={path} />}
    </div>
  )
}

function Settings({ path }: { path: string }) {
  const [settings, setSettings] = useState<Setting[]>()
  const [failed, setFailed] = useState(false)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  // Changes are sent one after another, so that quick clicks all count and arrive in order.
  const queue = useRef(Promise.resolve())
  const waiting = useRef(0)
  const [version, setVersion] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    listPermissions(path, controller.signal)
      .then((found) => {
        // What was clicked since then is newer, and loads them again itself.
        if (waiting.current === 0) setSettings(found)
        setFailed(false)
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true)
      })
    return () => controller.abort()
  }, [path, version])

  function save(work: () => Promise<void>) {
    waiting.current++
    setSaving(true)
    setError('')
    queue.current = queue.current.then(async () => {
      try {
        await work()
      } catch (failure) {
        setError((failure as Error).message)
      }
      waiting.current--
      if (waiting.current === 0) {
        setSaving(false)
        setVersion((current) => current + 1)
      }
    })
  }

  function change({ account, may }: Setting, permission: Permission, on: boolean) {
    const wanted = LABELS.map(([each]) => each).filter((each) =>
      each === permission ? on : may.includes(each) || (each === 'view' && on),
    )
    // Without view the rest is worth nothing.
    const next = wanted.includes('view') ? wanted : []
    // Shown at once. What the server says comes after it.
    setSettings((current) =>
      current?.map((each) => (each.account.id === account.id ? { ...each, may: next, from: path } : each)),
    )
    save(() => setPermission(path, account.id, next))
  }

  if (failed) return <p role="alert">Cannot load the permissions</p>
  if (!settings) return <p>Loading the permissions…</p>
  return (
    <>
      <p>
        <small>Owners may always do everything. A setting on a folder counts for everything in it.</small>
      </p>
      {settings.length === 0 && <p>There is nobody but owners yet</p>}
      {settings.map((setting) => (
        <fieldset key={setting.account.id} aria-busy={saving}>
          <legend>
            {setting.account.name}
            {setting.account.role === 'agent' && ' (agent)'}
          </legend>
          {LABELS.filter(
            ([permission]) => setting.account.role !== 'agent' || !NOT_FOR_AGENTS.includes(permission),
          ).map(([permission, label]) => (
            <label key={permission}>
              <input
                type="checkbox"
                checked={setting.may.includes(permission)}
                onChange={(event) => change(setting, permission, event.target.checked)}
              />{' '}
              {label}
            </label>
          ))}
          <small>
            {setting.from === null
              ? setting.account.role === 'agent'
                ? 'Nothing given yet'
                : 'Not limited anywhere'
              : setting.from === path
                ? 'Set here'
                : `Set on ${setting.from === '/' ? 'All assets' : `the folder ${setting.from}`}`}
          </small>
          {setting.from === path && (
            <button
              type="button"
              aria-label={`Remove the setting for ${setting.account.name}`}
              onClick={() => save(() => removePermission(path, setting.account.id))}
            >
              Remove setting
            </button>
          )}
        </fieldset>
      ))}
      {error && <p role="alert">{error}</p>}
    </>
  )
}

export default Permissions
