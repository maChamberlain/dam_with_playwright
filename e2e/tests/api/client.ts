import { randomUUID } from 'node:crypto'
import { crc32, deflateSync } from 'node:zlib'
import { expect, type APIRequestContext, type APIResponse } from '../test.ts'

export type Asset = {
  name: string
  path: string
  mimeType: string
  size: number
  thumbnail: 'none' | 'pending' | 'ready' | 'failed'
  title: string
  description: string
  tags: string[]
  /** When the contents last changed. */
  modified: string
  attachments: { name: string; type: string; size: number }[]
  /** In search results, the attachments that matched. */
  foundIn: string[]
  /** What has to be freed before this can change: its own path, or that of a folder it is in. */
  protectedBy: string | null
  /** Who did it, or null if it was before there were accounts. */
  uploadedBy: string | null
  changedBy: string | null
  changed: string | null
  /** What whoever asks may do with it. */
  may: Permission[]
}
export type Permission = 'view' | 'edit' | 'attach' | 'protect' | 'delete'
export const everything: Permission[] = ['view', 'edit', 'attach', 'protect', 'delete']
export type AssetPage = { items: Asset[]; total: number; offset: number; limit: number }

export const text = Buffer.from('hello')

/** The store is shared by all tests, so everything a test creates has a name of its own. */
export const unique = (label: string) => `${label}-${randomUUID()}`

export function createFolder(request: APIRequestContext, parent: string, name: string) {
  return request.post('/api/folders', { data: { parent, name } })
}

/** Creates a folder at the top for one test, and returns its path. */
export async function newFolder(request: APIRequestContext, label = 'api') {
  const name = unique(label)
  expect((await createFolder(request, '/', name)).status()).toBe(201)
  return `/${name}`
}

export function upload(
  request: APIRequestContext,
  folder: string,
  name: string,
  buffer: Buffer = text,
  mimeType = 'text/plain',
) {
  return request.post('/api/assets', { multipart: { folder, file: { name, mimeType, buffer } } })
}

/** Uploads and expects it to work. */
export async function uploaded(...args: Parameters<typeof upload>): Promise<Asset> {
  const response = await upload(...args)
  expect(response.status()).toBe(201)
  return response.json()
}

/** Sends the form as written here, for uploads that Playwright would tidy or refuse. */
export function uploadRaw(request: APIRequestContext, folder: string, fileName: string, mimeType?: string) {
  const lines = [
    '--boundary',
    'Content-Disposition: form-data; name="folder"',
    '',
    folder,
    '--boundary',
    `Content-Disposition: form-data; name="file"; filename="${fileName}"`,
    ...(mimeType ? [`Content-Type: ${mimeType}`] : []),
    '',
    'hello',
    '--boundary--',
    '',
  ]
  return request.post('/api/assets', {
    headers: { 'Content-Type': 'multipart/form-data; boundary=boundary' },
    data: Buffer.from(lines.join('\r\n')),
  })
}

export function list(
  request: APIRequestContext,
  folder: string,
  params: Record<string, string | number | boolean> = {},
) {
  return request.get('/api/assets', { params: { folder, ...params } })
}

export async function listed(...args: Parameters<typeof list>): Promise<AssetPage> {
  const response = await list(...args)
  expect(response.status()).toBe(200)
  return response.json()
}

/** Sends the body exactly as given, even when it is not valid JSON. */
export function saveMetadata(request: APIRequestContext, path: string, body: string) {
  return request.put('/api/assets/metadata', {
    params: { path },
    headers: { 'Content-Type': 'application/json' },
    data: Buffer.from(body),
  })
}

/** Saves text that belongs to a file. */
export function attach(
  request: APIRequestContext,
  path: string,
  name: string,
  text: string | Buffer,
  headers: Record<string, string> = {},
) {
  return request.put('/api/assets/attachments', {
    params: { path, name },
    headers: { 'Content-Type': 'text/plain', ...headers },
    data: Buffer.from(text),
  })
}

export const readAttachment = (request: APIRequestContext, path: string, name: string) =>
  request.get('/api/assets/attachments/content', { params: { path, name } })

/** Saves text that belongs to a folder, and so counts for every file in it. */
export function attachToFolder(request: APIRequestContext, path: string, name: string, text: string) {
  return request.put('/api/folders/attachments', {
    params: { path, name },
    headers: { 'Content-Type': 'text/plain' },
    data: Buffer.from(text),
  })
}

export const readFolderAttachment = (request: APIRequestContext, path: string, name: string) =>
  request.get('/api/folders/attachments/content', { params: { path, name } })

/** Protects a file or folder, or frees it. */
export function protect(request: APIRequestContext, kind: 'file' | 'folder', path: string, on = true) {
  const url = `/api/${kind === 'file' ? 'assets' : 'folders'}/protection`
  return request.put(url, { params: { path }, data: { protected: on } })
}

/** Protects and expects it to work. */
export async function protectedNow(request: APIRequestContext, kind: 'file' | 'folder', path: string) {
  expect((await protect(request, kind, path)).status()).toBe(200)
}

export type Account = { id: string; name: string; role: 'owner' | 'user' | 'agent' }
export const password = 'a long enough one'

/** Adds an account, as an owner, with a name of its own and the password above. */
export async function newAccount(request: APIRequestContext, label = 'user', role: Account['role'] = 'user') {
  const response = await request.post('/api/accounts', { data: { name: unique(label), password, role } })
  expect(response.status()).toBe(201)
  return (await response.json()) as Account
}

/** Adds an agent, as an owner, and returns it with its key. */
export async function newAgent(request: APIRequestContext, label = 'agent') {
  const response = await request.post('/api/accounts', { data: { name: unique(label), role: 'agent' } })
  expect(response.status()).toBe(201)
  const { key, ...account } = await response.json()
  return { account: account as Account, key: key as string }
}

/** Says what an account may do with a file or folder, and everything in it. */
export async function allow(request: APIRequestContext, path: string, account: Account, may: Permission[]) {
  const response = await request.put('/api/permissions', { params: { path, account: account.id }, data: { may } })
  expect(response.status()).toBe(200)
}

/** A word that no other test has. Hyphens would make it several. */
export const word = () => unique('w').replaceAll('-', '')

/** Attaches and expects it to work. */
export async function attached(...args: Parameters<typeof attach>) {
  expect((await attach(...args)).status()).toBe(200)
}

export async function expectRefusal(response: APIResponse, status: number, detail: string) {
  expect(response.status()).toBe(status)
  expect((await response.json()).detail).toBe(detail)
}

/** Waits for the thumbnail of a file, which is made after the upload returns. */
export async function expectThumbnailStatus(
  request: APIRequestContext,
  path: string,
  status: Asset['thumbnail'],
) {
  const folder = path.slice(0, path.lastIndexOf('/')) || '/'
  await expect
    .poll(async () => (await listed(request, folder)).items.find((item) => item.path === path)?.thumbnail, {
      timeout: 10_000,
    })
    .toBe(status)
}

/** Uploads a small image and waits for its thumbnail. */
export async function uploadImage(request: APIRequestContext, folder: string, name: string) {
  await uploaded(request, folder, name, png(10, 10), 'image/png')
  await expectThumbnailStatus(request, `${folder}/${name}`, 'ready')
}

/** A black PNG. To claim a size the pixels do not have, give the real size as well. */
export function png(width: number, height: number, real = { width, height }) {
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  // 8 bits per channel, RGB.
  header.set([8, 2, 0, 0, 0], 8)
  // Each row starts with a byte for its filter.
  const pixels = Buffer.alloc(real.height * (1 + real.width * 3))
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(pixels)),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

function chunk(type: string, data: Buffer) {
  const body = Buffer.concat([Buffer.from(type), data])
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length)
  const checksum = Buffer.alloc(4)
  checksum.writeUInt32BE(crc32(body))
  return Buffer.concat([length, body, checksum])
}
