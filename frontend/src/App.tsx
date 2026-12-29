import { useEffect, useState } from 'react'
import Accounts from './Accounts.tsx'
import FolderBrowser from './FolderBrowser.tsx'
import OwnPassword from './OwnPassword.tsx'
import SignIn from './SignIn.tsx'
import { getSession, SESSION_ENDED, signOut, type Account } from './api.ts'

type Session = {
  setUp: boolean
  /** Whose files are on the page. Still there when the session has ended by itself, to go on afterwards. */
  account: Account | null
  ended: boolean
}

function App() {
  const [message, setMessage] = useState('Connecting…')
  // Not known until the server has answered.
  const [session, setSession] = useState<Session>()
  const [view, setView] = useState<'files' | 'accounts' | 'password'>('files')
  // A change loads the files again, as they can be old after a while away.
  const [visit, setVisit] = useState(0)
  const [error, setError] = useState('')

  useEffect(() => {
    fetch('/api/status')
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`)
        return response.json()
      })
      .then((status: { repository: string }) => setMessage(`Connected to ${status.repository}`))
      .catch(() => setMessage('Cannot reach the server'))
    getSession()
      .then((found) => setSession({ ...found, ended: false }))
      .catch(() => setMessage('Cannot reach the server'))
  }, [])

  useEffect(() => {
    const end = () => setSession((current) => current?.account ? { ...current, ended: true } : current)
    window.addEventListener(SESSION_ENDED, end)
    return () => window.removeEventListener(SESSION_ENDED, end)
  }, [])

  function show(next: typeof view) {
    setView(next)
    if (next === 'files') setVisit((current) => current + 1)
  }

  function signedIn(account: Account) {
    // Someone else does not go on where the last one was.
    if (account.id !== session?.account?.id || account.role !== 'owner') setView('files')
    setSession({ setUp: true, account, ended: false })
    setVisit((current) => current + 1)
  }

  async function leave() {
    setError('')
    try {
      await signOut()
      setSession({ setUp: true, account: null, ended: false })
      setView('files')
    } catch (failure) {
      setError((failure as Error).message)
    }
  }

  const account = session?.account
  const active = Boolean(account) && !session?.ended
  const browsing = active && view === 'files'
  return (
    <>
      <header>
        <h1>Digital Assets</h1>
        <p role="status">{message}</p>
        {active && account && (
          <div className="account">
            <span>{account.name}</span>
            {account.role === 'owner' && (
              <button type="button" onClick={() => show('accounts')}>
                Accounts
              </button>
            )}
            <button type="button" onClick={() => show('password')}>
              My password
            </button>
            <button type="button" onClick={leave}>
              Sign out
            </button>
          </div>
        )}
      </header>
      <main>
        {error && <p role="alert">{error}</p>}
        {session && !active && <SignIn first={!session.setUp} ended={session.ended} onSignedIn={signedIn} />}
        {active && account && view === 'accounts' && (
          <Accounts
            self={account}
            onSelfChanged={() => {
              getSession()
                .then((found) => {
                  if (found.account) signedIn(found.account)
                  else setSession({ ...found, ended: false })
                })
                .catch(() => setMessage('Cannot reach the server'))
            }}
            onClose={() => show('files')}
          />
        )}
        {active && view === 'password' && <OwnPassword onClose={() => show('files')} />}
        {account && (
          // Hidden rather than removed, so that uploads go on and nothing that was typed is lost.
          <div hidden={!browsing} key={account.id}>
            <FolderBrowser active={browsing} visit={visit} owner={account.role === 'owner'} />
          </div>
        )}
      </main>
    </>
  )
}

export default App
