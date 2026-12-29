import { useEffect, useState, type SubmitEvent } from 'react'
import {
  addAccount,
  listAccounts,
  removeAccount,
  setAccountPassword,
  setAccountRole,
  type Account,
  type Role,
} from './api.ts'

type Props = {
  self: Account
  /** Your own account was changed or removed. */
  onSelfChanged: () => void
  onClose: () => void
}

/** Everyone who can sign in, for owners. */
function Accounts({ self, onSelfChanged, onClose }: Props) {
  const [accounts, setAccounts] = useState<Account[]>()
  const [failed, setFailed] = useState(false)
  const [version, setVersion] = useState(0)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [passwordFor, setPasswordFor] = useState<Account>()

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

  async function change(account: Account, question: string, work: () => Promise<unknown>) {
    if (!window.confirm(question)) return
    setError('')
    setNotice('')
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
      `Make "${account.name}" an owner? Owners can change and remove every account, also yours.`,
      () => setAccountRole(account.id, 'owner'),
    )
  const makeUser = (account: Account) =>
    change(account, `Make "${account.name}" a general user, who cannot manage accounts?`, () =>
      setAccountRole(account.id, 'user'),
    )
  const remove = (account: Account) =>
    change(account, `Remove the account "${account.name}"? What they uploaded stays.`, () => removeAccount(account.id))

  return (
    <section aria-label="Accounts" className="accounts">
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
                  <td>{account.role === 'owner' ? 'Owner' : 'General user'}</td>
                  {/* Named, so that the cell is not read out as all of its buttons. */}
                  <td aria-label="Actions" className="actions">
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
                    <button type="button" aria-label={`Remove ${account.name}`} onClick={() => remove(account)}>
                      Remove
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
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
      <AddForm onAdded={() => setVersion((current) => current + 1)} />
    </section>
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
      <button type="submit">Save password</button>{' '}
      <button type="button" onClick={onCancel}>
        Cancel
      </button>
      {error && <p role="alert">{error}</p>}
    </form>
  )
}

function AddForm({ onAdded }: { onAdded: () => void }) {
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
      await addAccount(name, password, role)
      setName('')
      setPassword('')
      setRole('user')
      onAdded()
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
      <p>
        <label>
          Role{' '}
          <select value={role} onChange={(event) => setRole(event.target.value as Role)}>
            <option value="user">General user</option>
            <option value="owner">Owner</option>
          </select>
        </label>
      </p>
      <button type="submit" disabled={saving}>
        Add account
      </button>
      {error && <p role="alert">{error}</p>}
    </form>
  )
}

export default Accounts
