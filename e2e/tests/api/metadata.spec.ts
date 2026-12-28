import { expect, test } from '@playwright/test'
import { listed, newFolder, saveMetadata, uploaded } from './client.ts'

let folder: string
let path: string

test.beforeEach(async ({ request }) => {
  folder = await newFolder(request)
  path = `${folder}/a.txt`
  expect(await uploaded(request, folder, 'a.txt')).toMatchObject({ title: '', description: '', tags: [] })
})

test('saves the title, description and tags', async ({ request }) => {
  const body = { title: ' Logo ', description: 'Main logo', tags: ['brand', ' print ', 'Brand'] }

  const saved = await saveMetadata(request, path, JSON.stringify(body))

  expect(saved.status()).toBe(200)
  expect(await saved.json()).toMatchObject({ path, title: 'Logo' })
  expect((await listed(request, folder)).items[0]).toMatchObject({
    title: 'Logo',
    description: 'Main logo',
    tags: ['brand', 'print'],
  })
})

test('replaces all the metadata, so fields left out are cleared', async ({ request }) => {
  const body = { title: 'Logo', description: 'Main logo', tags: ['brand'] }
  expect((await saveMetadata(request, path, JSON.stringify(body))).status()).toBe(200)

  expect((await saveMetadata(request, path, '{"title": "New"}')).status()).toBe(200)

  expect((await listed(request, folder)).items[0]).toMatchObject({ title: 'New', description: '', tags: [] })
})

const invalid = {
  'a title that is too long': JSON.stringify({ title: 'x'.repeat(201) }),
  'a description that is too long': JSON.stringify({ description: 'x'.repeat(2001) }),
  'a tag that is too long': JSON.stringify({ tags: ['x'.repeat(51)] }),
  'too many tags': JSON.stringify({ tags: Array.from({ length: 21 }, (_, number) => `t${number}`) }),
  'a blank tag': '{"tags": [" "]}',
  'a null tag': '{"tags": [null]}',
  'a tag with a comma': '{"tags": ["a,b"]}',
  'tags that are not a list': '{"tags": "brand"}',
  'a body that is not JSON': 'not json',
}
for (const [what, body] of Object.entries(invalid)) {
  test(`rejects ${what} and keeps what was there`, async ({ request }) => {
    expect((await saveMetadata(request, path, '{"title": "Logo"}')).status()).toBe(200)

    expect((await saveMetadata(request, path, body)).status()).toBe(400)

    expect((await listed(request, folder)).items[0].title).toBe('Logo')
  })
}

test('only edits files', async ({ request }) => {
  expect((await saveMetadata(request, folder, '{}')).status()).toBe(404)
  expect((await saveMetadata(request, `${path}x`, '{}')).status()).toBe(404)
  expect((await saveMetadata(request, 'a.txt', '{}')).status()).toBe(400)
  expect((await saveMetadata(request, `${folder}/../a.txt`, '{}')).status()).toBe(400)
})
