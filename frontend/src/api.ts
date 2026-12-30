/** Sent to the window when the server says that nobody is signed in. */
export const SESSION_ENDED = 'dam:session-ended'

/** Every request goes through here. The server only accepts a change with the token from its cookie. */
async function call(url: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers)
  const token = /(?:^|; )XSRF-TOKEN=([^;]*)/.exec(document.cookie)?.[1]
  if (token && init.method && init.method !== 'GET') headers.set('X-XSRF-TOKEN', decodeURIComponent(token))
  const response = await fetch(url, { ...init, headers })
  if (response.status === 401) window.dispatchEvent(new Event(SESSION_ENDED))
  return response
}

export type Role = 'owner' | 'user' | 'agent'
/** Only an agent says whether it has a key. */
export type Account = { id: string; name: string; role: Role; hasKey?: boolean }

/** Who is signed in. If it is not set up, there is no account at all yet. */
export async function getSession(): Promise<{ setUp: boolean; account: Account | null }> {
  const response = await call('/api/session')
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return response.json()
}

const json = (body: object) => ({
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
})

export async function signIn(name: string, password: string): Promise<Account> {
  const response = await send('POST', '/api/session', 'Could not sign in', json({ name, password }))
  return (await response.json()).account
}

/** Only possible while there is no account at all. Also signs in. */
export async function createFirstOwner(name: string, password: string): Promise<Account> {
  const response = await send('POST', '/api/setup', 'Could not create the owner', json({ name, password }))
  return (await response.json()).account
}

export async function signOut() {
  await send('DELETE', '/api/session', 'Could not sign out')
}

export async function changeOwnPassword(current: string, password: string) {
  await send('PUT', '/api/session/password', 'Could not change the password', json({ current, password }))
}

export async function listAccounts(signal?: AbortSignal): Promise<Account[]> {
  const response = await call('/api/accounts', { signal })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return response.json()
}

/** An agent gets a key instead of a password, which is only ever in this answer. */
export async function addAccount(name: string, password: string, role: Role): Promise<Account & { key?: string }> {
  const body = role === 'agent' ? { name, role } : { name, password, role }
  return (await send('POST', '/api/accounts', 'Could not add the account', json(body))).json()
}

/** The key it had stops working. */
export async function renewKey(id: string): Promise<{ key: string }> {
  return (await send('POST', `/api/accounts/${id}/key`, 'Could not make a new key')).json()
}

export async function cancelKey(id: string) {
  await send('DELETE', `/api/accounts/${id}/key`, 'Could not cancel the key')
}

export async function removeAccount(id: string) {
  await send('DELETE', `/api/accounts/${id}`, 'Could not remove the account')
}

export async function setAccountRole(id: string, role: Role) {
  await send('PUT', `/api/accounts/${id}/role`, 'Could not change the role', json({ role }))
}

export async function setAccountPassword(id: string, password: string) {
  await send('PUT', `/api/accounts/${id}/password`, 'Could not set the password', json({ password }))
}

export type Permission = 'view' | 'edit' | 'attach' | 'protect' | 'delete'

/**
 * Whether whoever is signed in may do something with it. This only decides what the page offers. The server
 * refuses the rest, so while nothing is known yet, everything is offered.
 */
export function can(item: { may?: Permission[] } | undefined, permission: Permission) {
  return item?.may?.includes(permission) ?? true
}

export type Folder = {
  name: string
  path: string
  /** What has to be freed before this can change: its own path, or that of a folder it is in. */
  protectedBy?: string | null
  may?: Permission[]
  /** There are folders in it to show. */
  hasFolders?: boolean
}

export async function listFolders(parent: string, signal?: AbortSignal): Promise<Folder[]> {
  const response = await call(`/api/folders?${new URLSearchParams({ parent })}`, { signal })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return response.json()
}

export type Asset = {
  name: string
  path: string
  mimeType: string
  size: number
  thumbnail: 'none' | 'pending' | 'ready' | 'failed'
  /** When the contents last changed. */
  modified: string
  attachments: Attachment[]
  /** In search results, the names of the attachments that matched. */
  foundIn: string[]
  /** As for a folder. */
  protectedBy?: string | null
  /** Who did it, and when. Nothing if that was before there were accounts. */
  uploadedBy?: string | null
  changedBy?: string | null
  changed?: string | null
  may?: Permission[]
} & Metadata

/** Text that belongs to a file. The size is in bytes. */
export type Attachment = { name: string; type: string; size: number }

/** The file itself: as a download, or to view if the server finds it is an image. */
export function contentUrl(path: string, view = false, version?: string) {
  const query = new URLSearchParams({ path, ...(view && { view: 'true' }), ...(version && { v: version }) })
  return `/api/assets/content?${query}`
}

export type Metadata = { title: string; description: string; tags: string[] }

export async function saveMetadata(path: string, metadata: Metadata): Promise<Asset> {
  const response = await call(`/api/assets/metadata?${new URLSearchParams({ path })}`, {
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

/** The version only makes the address a new one, so that the browser does not show an old picture. */
export function thumbnailUrl(path: string, version?: string) {
  return `/api/assets/thumbnail?${new URLSearchParams({ path, ...(version && { v: version }) })}`
}

/** A folder with attachments that a search found. */
export type FoundFolder = { name: string; path: string; foundIn: string[] }

export type AssetPage = {
  items: Asset[]
  total: number
  offset: number
  limit: number
  /** Only in search results. The total does not count them. */
  folders?: FoundFolder[]
}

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
  const response = await call(`/api/assets?${query}`, { signal })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return response.json()
}

/** Files in any folder whose name, title or tag contains the text, or with an attachment that has its words. */
export async function searchAssets(
  text: string,
  offset: number,
  limit: number,
  signal?: AbortSignal,
): Promise<AssetPage> {
  const query = new URLSearchParams({ q: text, offset: String(offset), limit: String(limit) })
  const response = await call(`/api/assets/search?${query}`, { signal })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return response.json()
}

export async function uploadAsset(folder: string, file: File): Promise<Asset> {
  const form = new FormData()
  form.append('folder', folder)
  form.append('file', file)
  // A lost connection rejects, so it gets the same message as a refusal without one.
  const response = await call('/api/assets', { method: 'POST', body: form }).catch(() => null)
  if (!response?.ok) {
    const problem = await response?.json().catch(() => null)
    throw new Error(problem?.detail ?? 'Could not upload the file')
  }
  return response.json()
}

async function send(method: 'DELETE' | 'GET' | 'POST' | 'PUT', url: string, fallback: string, init?: RequestInit) {
  // A lost connection rejects, so it gets the same message as a refusal without one.
  const response = await call(url, { ...init, method }).catch(() => null)
  if (!response?.ok) {
    const problem = await response?.json().catch(() => null)
    throw new Error(problem?.detail ?? fallback)
  }
  return response
}

/** Protects a file from every change, or frees it. */
export async function protectAsset(path: string, on: boolean): Promise<Asset> {
  const url = `/api/assets/protection?${new URLSearchParams({ path })}`
  return (await send('PUT', url, 'Could not change the protection', json({ protected: on }))).json()
}

/** Protects a folder and everything in it, or frees it. */
export async function protectFolder(path: string, on: boolean): Promise<Folder> {
  const url = `/api/folders/protection?${new URLSearchParams({ path })}`
  return (await send('PUT', url, 'Could not change the protection', json({ protected: on }))).json()
}

/** What protects a folder, and what may be done with it. */
export type FolderState = Pick<Folder, 'protectedBy' | 'may'>

export async function getFolderState(path: string, signal?: AbortSignal): Promise<FolderState> {
  const response = await call(`/api/folders/protection?${new URLSearchParams({ path })}`, { signal })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return response.json()
}

/** What someone may do with a file or folder, and the path where that was set, if anywhere. */
export type Setting = { account: Account; may: Permission[]; from: string | null }

export async function listPermissions(path: string, signal?: AbortSignal): Promise<Setting[]> {
  const response = await call(`/api/permissions?${new URLSearchParams({ path })}`, { signal })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return response.json()
}

const permissionUrl = (path: string, account: string) => `/api/permissions?${new URLSearchParams({ path, account })}`

export async function setPermission(path: string, account: string, may: Permission[]) {
  await send('PUT', permissionUrl(path, account), 'Could not save the permissions', json({ may }))
}

/** Leaves it to the folder above again. */
export async function removePermission(path: string, account: string) {
  await send('DELETE', permissionUrl(path, account), 'Could not remove the setting')
}

/** Replaces the bytes of a file. Its name, details and attachments stay. */
export async function replaceContents(path: string, file: File): Promise<Asset> {
  const body = new FormData()
  body.append('file', file)
  const url = `/api/assets/content?${new URLSearchParams({ path })}`
  return (await send('PUT', url, 'Could not replace the contents', { body })).json()
}

/** What an attachment belongs to. */
export type Owner = { kind: 'file' | 'folder'; path: string }

const attachmentsUrl = ({ kind, path }: Owner, name: string, rest = '') =>
  `/api/${kind === 'file' ? 'assets' : 'folders'}/attachments${rest}?${new URLSearchParams({ path, name })}`

export async function readAttachment(owner: Owner, name: string): Promise<string> {
  return (await send('GET', attachmentsUrl(owner, name, '/content'), 'Could not load the attachment')).text()
}

/** Saves the text, and returns everything attached there. A new one is refused if its name is taken. */
export async function saveAttachment(
  owner: Owner,
  name: string,
  text: string,
  isNew: boolean,
): Promise<Attachment[]> {
  const headers = { 'Content-Type': 'text/plain;charset=UTF-8', ...(isNew && { 'If-None-Match': '*' }) }
  const init = { headers, body: text }
  const response = await send('PUT', attachmentsUrl(owner, name), 'Could not save the attachment', init)
  const saved = await response.json()
  // For a file the answer is the whole file.
  return owner.kind === 'file' ? (saved as Asset).attachments : saved
}

export async function deleteAttachment(owner: Owner, name: string) {
  await send('DELETE', attachmentsUrl(owner, name), 'Could not delete the attachment')
}

export async function listFolderAttachments(path: string, signal?: AbortSignal): Promise<Attachment[]> {
  const response = await call(`/api/folders/attachments?${new URLSearchParams({ path })}`, { signal })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return response.json()
}

/** An attachment that counts for a file, and the path of what it is on. */
export type Applying = Attachment & { from: string; kind: 'file' | 'folder' }

/** Everything that counts for a file, from the top folder down to the file itself. */
export async function listApplying(path: string, signal?: AbortSignal): Promise<Applying[]> {
  const response = await call(`/api/assets/attachments/applying?${new URLSearchParams({ path })}`, { signal })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return response.json()
}

/** Moves a file to the trash. Returns what it is called there, to restore it with. */
export async function deleteAsset(path: string): Promise<{ id: string }> {
  return (await send('DELETE', `/api/assets?${new URLSearchParams({ path })}`, 'Could not delete the file')).json()
}

/** Moves a folder and everything in it to the trash. Returns the same as for a file. */
export async function deleteFolder(path: string): Promise<{ id: string }> {
  const query = new URLSearchParams({ path, recursive: 'true' })
  return (await send('DELETE', `/api/folders?${query}`, 'Could not delete the folder')).json()
}

/** Something in the trash. The path is where it was. */
export type TrashItem = {
  id: string
  kind: 'file' | 'folder'
  name: string
  path: string
  deleted: string
  may?: Permission[]
}

export async function listTrash(signal?: AbortSignal): Promise<TrashItem[]> {
  const response = await call('/api/trash', { signal })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return response.json()
}

/** Something in a deleted folder. The path is where it was. Only a file has a size. */
export type TrashContent = { name: string; kind: 'file' | 'folder'; path: string; size: number | null; may?: Permission[] }

export async function listTrashContents(id: string, path: string, signal?: AbortSignal): Promise<TrashContent[]> {
  const response = await call(`/api/trash/${id}/contents?${new URLSearchParams({ path })}`, { signal })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return response.json()
}

/** Returns where the item is now, and the paths of folders that stayed in the trash, as files have their names.
 * A part is something in a deleted folder, by where it was. Without one, all of it is restored. */
export async function restore(id: string, part?: string): Promise<{ path: string; left: string[] }> {
  const query = part === undefined ? '' : `?${new URLSearchParams({ path: part })}`
  const response = await send('POST', `/api/trash/${id}/restore${query}`, 'Could not restore it')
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
  const response = await call(url, {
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
  const response = await call('/api/folders', {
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
