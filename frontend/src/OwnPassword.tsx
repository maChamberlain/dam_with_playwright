import { useState, type SubmitEvent } from 'react'
import { changeOwnPassword } from './api.ts'

function OwnPassword({ onClose }: { onClose: () => void }) {
  const [current, setCurrent] = useState('')
  const [password, setPassword] = useState('')
  const [again, setAgain] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [saving, setSaving] = useState(false)

  async function submit(event: SubmitEvent) {
    event.preventDefault()
    setError('')
    setNotice('')
    if (password !== again) {
      setError('The new passwords are not the same')
      return
    }
    setSaving(true)
    try {
      await changeOwnPassword(current, password)
      setCurrent('')
      setPassword('')
      setAgain('')
      setNotice('Your password has changed')
    } catch (failure) {
      setError((failure as Error).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <section aria-label="My password">
      <button type="button" onClick={onClose}>
        Back to files
      </button>
      <div className="panel sign-in">
        <h2>My password</h2>
        <p>This signs you out everywhere else. A password needs at least 8 characters.</p>
        <form onSubmit={submit}>
          {(
            [
              ['Current password', current, setCurrent, 'current-password'],
              ['New password', password, setPassword, 'new-password'],
              ['New password again', again, setAgain, 'new-password'],
            ] as const
          ).map(([label, value, set, complete]) => (
            <p key={label}>
              <label>
                {label}{' '}
                <input
                  type="password"
                  value={value}
                  autoComplete={complete}
                  onChange={(event) => set(event.target.value)}
                />
              </label>
            </p>
          ))}
          <button type="submit" className="main" disabled={saving}>
            Change password
          </button>
          <p aria-live="polite">{notice}</p>
          {error && <p role="alert">{error}</p>}
        </form>
      </div>
    </section>
  )
}

export default OwnPassword
