import { useState, type SubmitEvent } from 'react'
import { createFirstOwner, signIn, type Account } from './api.ts'

type Props = {
  /** There is no account yet, so this makes the first one. */
  first: boolean
  /** The session ended while the page was in use. */
  ended: boolean
  onSignedIn: (account: Account) => void
}

function SignIn({ first, ended, onSignedIn }: Props) {
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  const [again, setAgain] = useState('')
  const [error, setError] = useState('')
  const [sending, setSending] = useState(false)

  async function submit(event: SubmitEvent) {
    event.preventDefault()
    setError('')
    if (first && password !== again) {
      setError('The passwords are not the same')
      return
    }
    setSending(true)
    try {
      onSignedIn(await (first ? createFirstOwner : signIn)(name, password))
    } catch (failure) {
      setError((failure as Error).message)
      setSending(false)
    }
  }

  return (
    <section className="panel sign-in">
      <h2>{first ? 'Create the first owner' : 'Sign in'}</h2>
      {first && <p>An owner manages the accounts of everyone else. The password needs at least 8 characters.</p>}
      {ended && <p>Your session has ended. Sign in again to go on.</p>}
      <form onSubmit={submit}>
        <p>
          <label>
            Name{' '}
            <input value={name} autoFocus autoComplete="username" onChange={(event) => setName(event.target.value)} />
          </label>
        </p>
        <p>
          <label>
            Password{' '}
            <input
              type="password"
              value={password}
              autoComplete={first ? 'new-password' : 'current-password'}
              onChange={(event) => setPassword(event.target.value)}
            />
          </label>
        </p>
        {first && (
          <p>
            <label>
              Password again{' '}
              <input
                type="password"
                value={again}
                autoComplete="new-password"
                onChange={(event) => setAgain(event.target.value)}
              />
            </label>
          </p>
        )}
        <button type="submit" className="main" disabled={sending}>
          {first ? 'Create owner' : 'Sign in'}
        </button>
        {error && <p role="alert">{error}</p>}
      </form>
    </section>
  )
}

export default SignIn
