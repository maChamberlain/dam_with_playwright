export type Folder = { name: string; path: string }

export async function listFolders(parent: string, signal?: AbortSignal): Promise<Folder[]> {
  const response = await fetch(`/api/folders?${new URLSearchParams({ parent })}`, { signal })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return response.json()
}

export type Asset = {
  name: string
  path: string
  mimeType: string
  size: number
  thumbnail: 'none' | 'pending' | 'ready' | 'failed'
} & Metadata

/** The file itself: as a download, or to view if the server finds it is an image. */
export function contentUrl(path: string, view = false) {
  const query = new URLSearchParams({ path, ...(view && { view: 'true' }) })
  return `/api/assets/content?${query}`
}

export type Metadata = { title: string; description: string; tags: string[] }

export async function saveMetadata(path: string, metadata: Metadata): Promise<Asset> {
  const response = await fetch(`/api/assets/metadata?${new URLSearchParams({ path })}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(metadata),
  }).catch(() => null)
  if (!response?.ok) {
    const problem = await response?.json().catch(() => null)
    throw new Error(problem?.detail ?? 'Could not save the details')
  }
  return response.json()
}

export function thumbnailUrl(path: string) {
  return `/api/assets/thumbnail?${new URLSearchParams({ path })}`
}

export type AssetPage = { items: Asset[]; total: number; offset: number; limit: number }

/** The files of a folder. For the top folder, the files of every folder. */
export async function listAssets(
  folder: string,
  offset: number,
  limit: number,
  signal?: AbortSignal,
): Promise<AssetPage> {
  const query = new URLSearchParams({
    folder,
    offset: String(offset),
    limit: String(limit),
    ...(folder === '/' && { recursive: 'true' }),
  })
  const response = await fetch(`/api/assets?${query}`, { signal })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return response.json()
}

/** Files in any folder whose name, title or tag contains the text. */
export async function searchAssets(
  text: string,
  offset: number,
  limit: number,
  signal?: AbortSignal,
): Promise<AssetPage> {
  const query = new URLSearchParams({ q: text, offset: String(offset), limit: String(limit) })
  const response = await fetch(`/api/assets/search?${query}`, { signal })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return response.json()
}

export async function uploadAsset(folder: string, file: File): Promise<Asset> {
  const form = new FormData()
  form.append('folder', folder)
  form.append('file', file)
  // A lost connection rejects, so it gets the same message as a refusal without one.
  const response = await fetch('/api/assets', { method: 'POST', body: form }).catch(() => null)
  if (!response?.ok) {
    const problem = await response?.json().catch(() => null)
    throw new Error(problem?.detail ?? 'Could not upload the file')
  }
  return response.json()
}

async function send(method: 'DELETE' | 'POST', url: string, fallback: string) {
  // A lost connection rejects, so it gets the same message as a refusal without one.
  const response = await fetch(url, { method }).catch(() => null)
  if (!response?.ok) {
    const problem = await response?.json().catch(() => null)
    throw new Error(problem?.detail ?? fallback)
  }
  return response
}

/** Moves a file to the trash. */
export async function deleteAsset(path: string) {
  await send('DELETE', `/api/assets?${new URLSearchParams({ path })}`, 'Could not delete the file')
}

/** Moves a folder and everything in it to the trash. */
export async function deleteFolder(path: string) {
  const query = new URLSearchParams({ path, recursive: 'true' })
  await send('DELETE', `/api/folders?${query}`, 'Could not delete the folder')
}

/** Something in the trash. The path is where it was. */
export type TrashItem = {
  id: string
  kind: 'file' | 'folder'
  name: string
  path: string
  deleted: string
}

export async function listTrash(signal?: AbortSignal): Promise<TrashItem[]> {
  const response = await fetch('/api/trash', { signal })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return response.json()
}

/** Returns where the item is now, and the paths of folders that stayed in the trash, as files have their names. */
export async function restore(id: string): Promise<{ path: string; left: string[] }> {
  const response = await send('POST', `/api/trash/${id}/restore`, 'Could not restore it')
  return response.json()
}

export async function deleteForever(id: string) {
  await send('DELETE', `/api/trash/${id}`, 'Could not delete it')
}

export async function emptyTrash() {
  await send('DELETE', '/api/trash', 'Could not empty the trash')
}

/** Where to move something to: the folder, and the name it will have there. */
export type Destination = { folder: string; name: string }

async function move<T>(url: string, destination: Destination, fallback: string): Promise<T> {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(destination),
  }).catch(() => null)
  if (!response?.ok) {
    const problem = await response?.json().catch(() => null)
    throw new Error(problem?.detail ?? fallback)
  }
  return response.json()
}

export function moveAsset(path: string, destination: Destination) {
  const url = `/api/assets/move?${new URLSearchParams({ path })}`
  return move<Asset>(url, destination, 'Could not move the file')
}

export function moveFolder(path: string, destination: Destination) {
  const url = `/api/folders/move?${new URLSearchParams({ path })}`
  return move<Folder>(url, destination, 'Could not move the folder')
}

export async function createFolder(parent: string, name: string): Promise<void> {
  const response = await fetch('/api/folders', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ parent, name }),
  }).catch(() => null)
  if (!response?.ok) {
    const problem = await response?.json().catch(() => null)
    throw new Error(problem?.detail ?? 'Could not create the folder')
  }
}

/** Creates a folder, unless there already is one. */
export async function ensureFolder(parent: string, name: string): Promise<void> {
  try {
    await createFolder(parent, name)
  } catch (refusal) {
    const existing = await listFolders(parent).catch(() => [])
    if (!existing.some((folder) => folder.name === name)) throw refusal
  }
}
