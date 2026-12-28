import { expect, test } from '@playwright/test'
import {
  createFolder,
  expectRefusal,
  list,
  listed,
  newFolder,
  text,
  unique,
  upload,
  uploaded,
  uploadRaw,
} from './client.ts'

test('uploads a file and returns the asset', async ({ request }) => {
  const name = `${unique('file')}.txt`

  const asset = await uploaded(request, '/', name)

  expect(asset).toMatchObject({ name, path: `/${name}`, mimeType: 'text/plain', size: text.length })
  const stored = await request.get('/api/assets/content', { params: { path: `/${name}` } })
  expect(await stored.body()).toEqual(text)
})

test('rejects a duplicate name and keeps the original', async ({ request }) => {
  const folder = await newFolder(request)
  await uploaded(request, folder, 'a.txt')

  const second = await upload(request, folder, 'a.txt', Buffer.from('something else'))

  await expectRefusal(second, 409, 'A file with that name already exists')
  const kept = await request.get('/api/assets/content', { params: { path: `${folder}/a.txt` } })
  expect(await kept.body()).toEqual(text)
})

test('reports a missing folder', async ({ request }) => {
  const missing = `/${unique('missing')}`

  expect((await upload(request, missing, 'a.txt')).status()).toBe(404)
  expect((await list(request, missing)).status()).toBe(404)
})

for (const name of ['', '..', 'a/b', 'a:b', 'jcr:content']) {
  test(`rejects the file name "${name}"`, async ({ request }) => {
    const folder = await newFolder(request)

    expect((await uploadRaw(request, folder, name, 'text/plain')).status()).toBe(400)
    expect((await listed(request, folder)).total).toBe(0)
  })
}

test('does not treat a file as a folder', async ({ request }) => {
  const folder = await newFolder(request)
  await uploaded(request, folder, 'a.txt')
  const file = `${folder}/a.txt`

  expect((await upload(request, file, 'child.txt')).status()).toBe(404)
  expect((await request.get('/api/folders', { params: { parent: file } })).status()).toBe(404)
  expect((await createFolder(request, file, 'child')).status()).toBe(404)
})

test('uses a generic type when the client sends none', async ({ request }) => {
  const response = await uploadRaw(request, await newFolder(request), 'a.txt')

  expect(response.status()).toBe(201)
  expect((await response.json()).mimeType).toBe('application/octet-stream')
})

test('creates only one item when uploads and folders race', async ({ request }) => {
  const folder = await newFolder(request)
  for (let round = 0; round < 20; round++) {
    const name = `contested-${round}`

    const responses = await Promise.all(
      [0, 1, 2].flatMap(() => [upload(request, folder, name), createFolder(request, folder, name)]),
    )

    const statuses = responses.map((response) => response.status()).sort()
    expect(statuses).toEqual([201, 409, 409, 409, 409, 409])
  }
})

test('lists the assets in a folder', async ({ request }) => {
  const folder = await newFolder(request)
  await uploaded(request, folder, 'a.txt')

  const { items } = await listed(request, folder)

  expect(items).toHaveLength(1)
  expect(items[0]).toMatchObject({
    name: 'a.txt',
    path: `${folder}/a.txt`,
    mimeType: 'text/plain',
    size: text.length,
  })
})

test('lists the assets in a folder and every folder inside it when asked', async ({ request }) => {
  const folder = await newFolder(request)
  expect((await createFolder(request, folder, 'inner')).status()).toBe(201)
  await uploaded(request, folder, 'b.txt')
  await uploaded(request, `${folder}/inner`, 'a.txt')

  const everything = await listed(request, folder, { recursive: true })

  expect(everything.total).toBe(2)
  expect(everything.items.map((item) => item.path)).toEqual([`${folder}/inner/a.txt`, `${folder}/b.txt`])
  expect((await listed(request, folder, { recursive: false })).total).toBe(1)
})

test('pages through the files in name order', async ({ request }) => {
  const folder = await newFolder(request)
  for (const name of ['c.txt', 'a.txt', 'B.txt']) await uploaded(request, folder, name)
  expect((await createFolder(request, folder, 'sub')).status()).toBe(201)

  const first = await listed(request, folder, { limit: 2 })
  expect(first.items.map((item) => item.name)).toEqual(['a.txt', 'B.txt'])
  expect(first).toMatchObject({ total: 3, offset: 0, limit: 2 })

  const second = await listed(request, folder, { offset: 2 })
  expect(second.items.map((item) => item.name)).toEqual(['c.txt'])
  expect(second).toMatchObject({ total: 3, limit: 20 })

  expect(await listed(request, folder, { offset: 2147483647 })).toMatchObject({ items: [], total: 3 })
})

for (const [parameter, value] of [
  ['offset', '-1'],
  ['limit', '0'],
  ['limit', '101'],
  ['limit', 'many'],
]) {
  test(`rejects a page with ${parameter} ${value}`, async ({ request }) => {
    expect((await list(request, '/', { [parameter]: value })).status()).toBe(400)
  })
}
