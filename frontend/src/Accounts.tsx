import { useEffect, useState, type SubmitEvent } from 'react'
import {
  addAccount,
  cancelKey,
  listAccounts,
  removeAccount,
  renewKey,
  setAccountPassword,
  setAccountRole,
  type Account,
  type Role,
} from './api.ts'
import { useQuestion, type Question } from './question.tsx'

function roleOf(account: Account) {
  if (account.role === 'agent') return account.hasKey ? 'Agent' : 'Agent, without a key'
  return account.role === 'owner' ? 'Owner' : 'General user'
}

type Key = { name: string; key: string }

type Props = {
  self: Account
  /** Your own account was changed or removed. */
  onSelfChanged: () => void
  onClose: () => void
}

/** Everyone who can sign in, and the agents, for owners. */
function Accounts({ self, onSelfChanged, onClose }: Props) {
  const [accounts, setAccounts] = useState<Account[]>()
  const [failed, setFailed] = useState(false)
  const [version, setVersion] = useState(0)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [passwordFor, setPasswordFor] = useState<Account>()
  const [newKey, setNewKey] = useState<Key>()
  const [ask, asked] = useQuestion()

  useEffect(() => {
    const controller = new AbortController()
    listAccounts(controller.signal)
      .then((found) => {
        setAccounts(found)
        setFailed(false)
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true)
      })
    return () => controller.abort()
  }, [version])

  async function change(account: Account, question: Question | null, work: () => Promise<unknown>) {
    if (question && !(await ask(question))) return
    setError('')
    setNotice('')
    // The one that is shown may be about to stop working.
    setNewKey(undefined)
    try {
      await work()
      if (account.id === self.id) onSelfChanged()
      else setVersion((current) => current + 1)
    } catch (failure) {
      setError((failure as Error).message)
    }
  }

  const makeOwner = (account: Account) =>
    change(
      account,
      {
        title: `Make "${account.name}" an owner?`,
        more: 'Owners can change and remove every account, also yours.',
        yes: 'Make owner',
      },
      () => setAccountRole(account.id, 'owner'),
    )
  const makeUser = (account: Account) =>
    change(
      account,
      { title: `Make "${account.name}" a general user, who cannot manage accounts?`, yes: 'Make general user' },
      () => setAccountRole(account.id, 'user'),
    )
  const renew = (account: Account) =>
    change(
      account,
      account.hasKey
        ? {
            title: `Make a new key for "${account.name}"?`,
            more: 'The one it has stops working at once.',
            yes: 'Make new key',
          }
        : null,
      async () => setNewKey({ name: account.name, key: (await renewKey(account.id)).key }),
    )
  const cancel = (account: Account) =>
    change(
      account,
      {
        title: `Cancel the key of "${account.name}"?`,
        more: 'It can do nothing until you make a new one. Its permissions stay.',
        yes: 'Cancel key',
        no: 'Keep key',
        danger: true,
      },
      () => cancelKey(account.id),
    )
  const remove = (account: Account) =>
    change(
      account,
      {
        title: `Remove the account "${account.name}"?`,
        more: 'What they uploaded stays.',
        yes: 'Remove',
        danger: true,
      },
      () => removeAccount(account.id),
    )

  return (
    <section aria-label="Accounts" className="accounts">
      {asked}
      <button type="button" onClick={onClose}>
        Back to files
      </button>
      <div className="panel">
        <h2>Accounts</h2>
        {error && <p role="alert">{error}</p>}
        <p aria-live="polite">{notice}</p>
        {failed ? (
          <p role="alert">Cannot load the accounts</p>
        ) : !accounts ? (
          <p>Loading the accounts…</p>
        ) : (
          <table>
            <caption>Accounts</caption>
            <thead>
              <tr>
                <th scope="col">Name</th>
                <th scope="col">Role</th>
                <th scope="col">Actions</th>
              </tr>
            </thead>
            <tbody>
              {accounts.map((account) => (
                <tr key={account.id}>
                  <td>
                    {account.name}
                    {account.id === self.id && ' (you)'}
                  </td>
                  <td>{roleOf(account)}</td>
                  {/* Named, so that the cell is not read out as all of its buttons. */}
                  <td aria-label="Actions" className="actions">
                    {account.role === 'agent' ? (
                      <>
                        <button type="button" aria-label={`New key for ${account.name}`} onClick={() => renew(account)}>
                          New key
                        </button>{' '}
                        {account.hasKey && (
                          <>
                            <button
                              type="button"
                              className="danger"
                              aria-label={`Cancel the key of ${account.name}`}
                              onClick={() => cancel(account)}
                            >
                              Cancel key
                            </button>{' '}
                          </>
                        )}
                      </>
                    ) : (
                      <>
                        {account.role === 'owner' ? (
                          <button
                            type="button"
                            aria-label={`Make ${account.name} a general user`}
                            onClick={() => makeUser(account)}
                          >
                            Make general user
                          </button>
                        ) : (
                          <button
                            type="button"
                            aria-label={`Make ${account.name} an owner`}
                            onClick={() => makeOwner(account)}
                          >
                            Make owner
                          </button>
                        )}{' '}
                        {account.id !== self.id && (
                          <>
                            <button
                              type="button"
                              aria-label={`Set password for ${account.name}`}
                              onClick={() => {
                                setNotice('')
                                setPasswordFor(account)
                              }}
                            >
                              Set password
                            </button>{' '}
                          </>
                        )}
                      </>
                    )}
                    <button
                      type="button"
                      className="danger"
                      aria-label={`Remove ${account.name}`}
                      onClick={() => remove(account)}
                    >
                      Remove
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {newKey && <NewKey key={newKey.key} name={newKey.name} value={newKey.key} onDone={() => setNewKey(undefined)} />}
        {passwordFor && (
          <PasswordForm
            key={passwordFor.id}
            account={passwordFor}
            onSaved={() => {
              setPasswordFor(undefined)
              setNotice(`${passwordFor.name} has a new password and is signed out`)
            }}
            onCancel={() => setPasswordFor(undefined)}
          />
        )}
      </div>
      <AddForm
        onAdded={({ name, key }) => {
          setNewKey(key ? { name, key } : undefined)
          setVersion((current) => current + 1)
        }}
      />
    </section>
  )
}

/** The only time a key can be seen. */
function NewKey({ name, value, onDone }: { name: string; value: string; onDone: () => void }) {
  const [copied, setCopied] = useState('')

  async function copy() {
    try {
      await navigator.clipboard.writeText(value)
      setCopied('Copied')
    } catch {
      setCopied('Could not copy it. Select the key and copy it yourself')
    }
  }

  return (
    <div className="new-key">
      <p>
        <label>
          Key of {name}{' '}
          <input readOnly autoFocus value={value} spellCheck={false} onFocus={(event) => event.target.select()} />
        </label>{' '}
        <button type="button" onClick={copy}>
          Copy key
        </button>{' '}
        <button type="button" onClick={onDone}>
          Done
        </button>{' '}
        <span role="status">{copied}</span>
      </p>
      <p>
        <strong>Copy it now, as it is not shown again.</strong> Whoever has it can do what {name} may do. A new
        agent may do nothing until you give it permissions on a folder or file.
      </p>
    </div>
  )
}

type PasswordProps = { account: Account; onSaved: () => void; onCancel: () => void }

function PasswordForm({ account, onSaved, onCancel }: PasswordProps) {
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')

  async function submit(event: SubmitEvent) {
    event.preventDefault()
    setError('')
    try {
      await setAccountPassword(account.id, password)
      onSaved()
    } catch (failure) {
      setError((failure as Error).message)
    }
  }

  return (
    <form onSubmit={submit}>
      <label>
        New password for {account.name}{' '}
        <input
          type="password"
          value={password}
          autoFocus
          autoComplete="new-password"
          onChange={(event) => setPassword(event.target.value)}
        />
      </label>{' '}
      <button type="submit" className="main">Save password</button>{' '}
      <button type="button" onClick={onCancel}>
        Cancel
      </button>
      {error && <p role="alert">{error}</p>}
    </form>
  )
}

function AddForm({ onAdded }: { onAdded: (added: Account & { key?: string }) => void }) {
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  const [role, setRole] = useState<Role>('user')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  async function submit(event: SubmitEvent) {
    event.preventDefault()
    setError('')
    setSaving(true)
    try {
      const added = await addAccount(name, password, role)
      setName('')
      setPassword('')
      setRole('user')
      onAdded(added)
    } catch (failure) {
      setError((failure as Error).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <form className="panel sign-in" aria-label="New account" onSubmit={submit}>
      <h2>New account</h2>
      <p>
        <label>
          Name <input value={name} autoComplete="off" onChange={(event) => setName(event.target.value)} />
        </label>
      </p>
      <p>
        <label>
          Role{' '}
          <select value={role} onChange={(event) => setRole(event.target.value as Role)}>
            <option value="user">General user</option>
            <option value="owner">Owner</option>
            <option value="agent">Agent</option>
          </select>
        </label>
      </p>
      {role === 'agent' ? (
        <p>
          <small>An agent is a program. It gets a key instead of a password, and may do nothing at first.</small>
        </p>
      ) : (
        <p>
          <label>
            Password{' '}
            <input
              type="password"
              value={password}
              autoComplete="new-password"
              aria-describedby="new-account-help"
              onChange={(event) => setPassword(event.target.value)}
            />
          </label>{' '}
          <small id="new-account-help">At least 8 characters. They can change it after signing in.</small>
        </p>
      )}
      <button type="submit" className="main" disabled={saving}>
        Add account
      </button>
      {error && <p role="alert">{error}</p>}
    </form>
  )
}

export default Accounts
