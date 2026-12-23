export type Folder = { name: string; path: string }

export async function listFolders(parent: string, signal?: AbortSignal): Promise<Folder[]> {
  const response = await fetch(`/api/folders?${new URLSearchParams({ parent })}`, { signal })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return response.json()
}

export async function createFolder(parent: string, name: string): Promise<void> {
  const response = await fetch('/api/folders', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ parent, name }),
  })
  if (!response.ok) {
    const problem = await response.json().catch(() => null)
    throw new Error(problem?.detail ?? 'Could not create the folder')
  }
}
