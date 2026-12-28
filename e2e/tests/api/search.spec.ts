import { expect, test, type APIRequestContext } from '@playwright/test'
import {
  createFolder,
  expectRefusal,
  newFolder,
  saveMetadata,
  unique,
  uploaded,
  type AssetPage,
} from './client.ts'

// That a search uses an index cannot be seen here. The backend's SearchIndexTest checks it.

let top: string
/** In every name a test searches for, so that tests do not find each other's files. */
let id: string

test.beforeEach(async ({ request }) => {
  id = unique('id')
  top = await newFolder(request)
  await createFolder(request, top, 'inner')
})

const search = (request: APIRequestContext, q: string, params: Record<string, number> = {}) =>
  request.get('/api/assets/search', { params: { q, ...params } })

async function found(...args: Parameters<typeof search>): Promise<AssetPage> {
  const response = await search(...args)
  expect(response.status()).toBe(200)
  return response.json()
}

const names = (page: AssetPage) => page.items.map((item) => item.name)

test('finds files in every folder by part of their name, ignoring case', async ({ request }) => {
  await uploaded(request, top, `Logo-${id}.txt`)
  await uploaded(request, `${top}/inner`, `old-logo-${id.toUpperCase()}.txt`)
  await uploaded(request, top, 'unrelated.txt')

  const page = await found(request, `LOGO-${id}`)

  expect(page.total).toBe(2)
  expect(page.items.map((item) => item.path)).toEqual([
    `${top}/Logo-${id}.txt`,
    `${top}/inner/old-logo-${id.toUpperCase()}.txt`,
  ])
})

test('finds files by title or tag, but not description', async ({ request }) => {
  const details = {
    'a.txt': { title: `The ${id} Title`, description: '', tags: ['other', 'x'] },
    'b.txt': { title: '', description: '', tags: ['other', `Tag-${id}`] },
    'c.txt': { title: '', description: `about ${id}`, tags: ['other', 'x'] },
  }
  for (const [name, body] of Object.entries(details)) {
    await uploaded(request, top, name)
    expect((await saveMetadata(request, `${top}/${name}`, JSON.stringify(body))).status()).toBe(200)
  }

  expect(names(await found(request, id.toUpperCase()))).toEqual(['a.txt', 'b.txt'])
})

test('treats wildcards as ordinary text', async ({ request }) => {
  await uploaded(request, top, `${id}_100%.txt`)
  await uploaded(request, top, `${id}x1000.txt`)

  expect(names(await found(request, `${id}_100%`))).toEqual([`${id}_100%.txt`])
  expect(names(await found(request, `${id}\\`))).toEqual([])
})

test('finds only files', async ({ request }) => {
  expect((await createFolder(request, top, `folder-${id}`)).status()).toBe(201)

  expect((await found(request, id)).total).toBe(0)
})

test('pages through the results', async ({ request }) => {
  for (const name of ['c', 'a', 'b']) await uploaded(request, top, `${name}-${id}.txt`)

  const page = await found(request, id, { offset: 1, limit: 1 })

  expect(page).toMatchObject({ total: 3, offset: 1, limit: 1 })
  expect(names(page)).toEqual([`b-${id}.txt`])
  expect((await search(request, id, { limit: 101 })).status()).toBe(400)
})

test('refuses a blank search', async ({ request }) => {
  await expectRefusal(await search(request, '  '), 400, 'Enter something to search for')
})
