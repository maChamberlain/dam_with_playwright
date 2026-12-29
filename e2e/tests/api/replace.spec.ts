import { expect, test, type APIRequestContext } from '@playwright/test'
import {
  attached,
  expectRefusal,
  expectThumbnailStatus,
  listed,
  newFolder,
  png,
  saveMetadata,
  uploaded,
  uploadImage,
} from './client.ts'

let folder: string

test.beforeEach(async ({ request }) => {
  folder = await newFolder(request)
})

const replace = (request: APIRequestContext, path: string, buffer: Buffer, mimeType = 'text/plain') =>
  request.put('/api/assets/content', {
    params: { path },
    multipart: { file: { name: 'other-name.txt', mimeType, buffer } },
  })

const bytes = async (request: APIRequestContext, path: string) =>
  (await request.get('/api/assets/content', { params: { path } })).body()

test('replaces the contents of a file and keeps everything about it', async ({ request }) => {
  const path = `${folder}/a.txt`
  const before = await uploaded(request, folder, 'a.txt')
  await saveMetadata(request, path, '{"title": "Kept", "tags": ["one"]}')
  await attached(request, path, 'rules.md', 'kept')

  const response = await replace(request, path, Buffer.from('new contents'))

  expect(response.status()).toBe(200)
  const after = await response.json()
  expect(after).toMatchObject({ path, size: 12, title: 'Kept', tags: ['one'], attachments: [{ name: 'rules.md' }] })
  expect(Date.parse(after.modified)).toBeGreaterThan(Date.parse(before.modified))
  expect((await bytes(request, path)).toString()).toBe('new contents')
  expect((await listed(request, folder)).total).toBe(1)
})

test('makes the thumbnail again', async ({ request }) => {
  const path = `${folder}/a.png`
  await uploadImage(request, folder, 'a.png')
  const thumbnail = () => request.get('/api/assets/thumbnail', { params: { path } })
  const width = async () => (await (await thumbnail()).body()).readUInt32BE(16)
  expect(await width()).toBe(10)

  expect((await replace(request, path, png(30, 20), 'image/png')).status()).toBe(200)

  await expectThumbnailStatus(request, path, 'ready')
  expect(await width()).toBe(30)

  expect((await (await replace(request, path, Buffer.from('text'))).json()).thumbnail).toBe('none')
  expect((await thumbnail()).status()).toBe(404)
})

test('keeps the type when the client does not know it', async ({ request }) => {
  await uploaded(request, folder, 'a.md', Buffer.from('one'), 'text/markdown')

  const response = await replace(request, `${folder}/a.md`, Buffer.from('two'), 'application/octet-stream')

  expect((await response.json()).mimeType).toBe('text/markdown')
})

test('replaces only a file that is there', async ({ request }) => {
  await expectRefusal(await replace(request, `${folder}/a.txt`, Buffer.from('x')), 404, 'File not found')
  expect((await replace(request, folder, Buffer.from('x'))).status()).toBe(404)
  expect((await listed(request, folder)).total).toBe(0)
})
