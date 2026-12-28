import { expect, test } from '@playwright/test'
import {
  createFolder,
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

test('numbers a file whose name is taken and keeps the original', async ({ request }) => {
  const folder = await newFolder(request)
  await uploaded(request, folder, 'a.txt')

  const second = await uploaded(request, folder, 'a.txt', Buffer.from('something else'))
  const third = await uploaded(request, folder, 'a.txt')

  expect(second).toMatchObject({ name: 'a(1).txt', path: `${folder}/a(1).txt` })
  expect(third.name).toBe('a(2).txt')
  const kept = await request.get('/api/assets/content', { params: { path: `${folder}/a.txt` } })
  expect(await kept.body()).toEqual(text)
})

for (const [name, numbered] of [
  ['README', 'README(1)'],
  ['.env', '.env(1)'],
  ['a.b.txt', 'a.b(1).txt'],
]) {
  test(`numbers a second "${name}" as "${numbered}"`, async ({ request }) => {
    const folder = await newFolder(request)
    await uploaded(request, folder, name)

    expect((await uploaded(request, folder, name)).name).toBe(numbered)
  })
}

test('numbers a file whose name a folder has', async ({ request }) => {
  const folder = await newFolder(request)
  await createFolder(request, folder, 'v1.0')

  expect((await uploaded(request, folder, 'v1.0')).name).toBe('v1(1).0')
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

test('keeps every file and at most one folder when uploads and folders race', async ({ request }) => {
  const folder = await newFolder(request)
  for (let round = 0; round < 20; round++) {
    const name = `contested-${round}`

    const responses = await Promise.all(
      [0, 1, 2].flatMap(() => [upload(request, folder, name), createFolder(request, folder, name)]),
    )

    const [files, folders] = [0, 1].map((kind) => responses.filter((_, index) => index % 2 === kind))
    expect(files.map((response) => response.status())).toEqual([201, 201, 201])
    const names = await Promise.all(files.map(async (response) => (await response.json()).name))
    expect(new Set(names).size).toBe(3)
    const created = folders.filter((response) => response.status() === 201)
    expect(created.length).toBeLessThanOrEqual(1)
    expect(folders.filter((response) => response.status() === 409)).toHaveLength(3 - created.length)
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
