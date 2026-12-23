import { useEffect, useState } from 'react'
import FolderBrowser from './FolderBrowser.tsx'

function App() {
  const [message, setMessage] = useState('Connecting…')

  useEffect(() => {
    fetch('/api/status')
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`)
        return response.json()
      })
      .then((status: { repository: string }) => setMessage(`Connected to ${status.repository}`))
      .catch(() => setMessage('Cannot reach the server'))
  }, [])

  return (
    <>
      <header>
        <h1>Digital Assets</h1>
        <p role="status">{message}</p>
      </header>
      <main>
        <FolderBrowser />
      </main>
    </>
  )
}

export default App
