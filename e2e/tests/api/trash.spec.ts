import { answer, expect, owner, test, type APIRequestContext } from '../test.ts'
import {
  attached,
  attachToFolder,
  allow,
  createFolder,
  expectRefusal,
  expectThumbnailStatus,
  list,
  listed,
  newAccount,
  newAgent,
  newFolder,
  password,
  protect,
  protectedNow,
  readAttachment,
  readFolderAttachment,
  saveMetadata,
  text,
  unique,
  uploaded,
  uploadImage,
  word,
  everything,
} from './client.ts'

// Emptying the trash affects every test that uses it. So this file runs after all others (see
// playwright.config.ts), as some of those undo a delete. Tests in one file run one after another.

type TrashItem = { id: string; kind: 'file' | 'folder'; name: string; path: string; deleted: string; deletedBy: string | null; may: string[] }

async function trash(request: APIRequestContext): Promise<TrashItem[]> {
  const response = await request.get('/api/trash')
  expect(response.status()).toBe(200)
  return response.json()
}

/** Deletes a file or folder, and returns it as it is in the trash. */
async function trashed(request: APIRequestContext, kind: 'assets' | 'folders', path: string) {
  const params = { path, ...(kind === 'folders' && { recursive: true }) }
  const response = await request.delete(`/api/${kind}`, { params })
  expect(response.status()).toBe(200)
  const item = (await trash(request)).find((candidate) => candidate.path === path)
  expect(item, `${path} in the trash`).toBeDefined()
  expect(await response.json()).toEqual({ id: item!.id })
  return item!
}

const restore = (request: APIRequestContext, id: string) => request.post(`/api/trash/${id}/restore`)

/** The files and folders with an attachment that has these words. */
async function results(request: APIRequestContext, q: string) {
  const response = await request.get('/api/assets/search', { params: { q } })
  const { items, folders } = await response.json()
  return [...folders, ...items].map(({ name, foundIn }: { name: string; foundIn: string[] }) => [name, foundIn])
}

test('what was deleted keeps the permissions that counted for it', async ({ request, visitor }) => {
  const folder = await newFolder(request)
  const dana = await newAccount(request, 'Dana')
  const hers = await visitor({ name: dana.name, password })
  await createFolder(request, folder, 'secret')
  for (const name of ['hidden', 'seen', 'edited', 'free']) await uploaded(request, folder, `${name}.txt`)
  await uploaded(request, `${folder}/secret`, 'inside.txt')
  await allow(request, `${folder}/hidden.txt`, dana, [])
  await allow(request, `${folder}/secret`, dana, [])
  await allow(request, folder, dana, ['view'])
  await allow(request, `${folder}/edited.txt`, dana, ['view', 'edit'])
  await allow(request, `${folder}/free.txt`, dana, ['view', 'edit', 'delete'])
  const items: Record<string, TrashItem> = {}
  for (const name of ['hidden', 'seen', 'edited', 'free']) {
    items[name] = await trashed(request, 'assets', `${folder}/${name}.txt`)
  }
  items.inside = await trashed(request, 'assets', `${folder}/secret/inside.txt`)
  const mine = async () => (await trash(hers)).filter(({ path }) => path.startsWith(folder)).map(({ path }) => path).sort()

  expect(await mine()).toEqual(['edited', 'free', 'seen'].map((name) => `${folder}/${name}.txt`))
  for (const { id } of [items.hidden, items.inside]) {
    await expectRefusal(await restore(hers, id), 404, 'That is no longer in the trash')
    await expectRefusal(await hers.delete(`/api/trash/${id}`), 404, 'That is no longer in the trash')
  }
  expect((await trash(hers)).find(({ id }) => id === items.edited.id)!.may).toEqual(['view', 'edit'])
  const forGood = (item: TrashItem) => hers.delete(`/api/trash/${item.id}`)
  await expectRefusal(await restore(hers, items.seen.id), 403, `You may not change "${folder}/seen.txt"`)
  await expectRefusal(await forGood(items.edited), 403, `You may not delete "${folder}/edited.txt" for good`)
  // The place it goes back to may not change either.
  await expectRefusal(await restore(hers, items.edited.id), 403, `You may not change "${folder}"`)

  // Emptying takes only what they may delete for good.
  expect((await hers.delete('/api/trash')).status()).toBe(204)
  const left = (await trash(request)).map(({ id }) => id)
  expect(left).toEqual(expect.arrayContaining([items.hidden.id, items.inside.id, items.seen.id, items.edited.id]))
  expect(left).not.toContain(items.free.id)
})

test('restoring lets nobody see or do more than before', async ({ request, visitor }) => {
  const folder = await newFolder(request)
  const dana = await newAccount(request, 'Dana')
  const hers = await visitor({ name: dana.name, password })
  await createFolder(request, folder, 'secret')
  await createFolder(request, folder, 'read')
  await uploaded(request, `${folder}/secret`, 'a.txt')
  await uploaded(request, `${folder}/read`, 'b.txt')
  await allow(request, `${folder}/secret`, dana, [])
  await allow(request, `${folder}/read`, dana, ['view'])
  const a = await trashed(request, 'assets', `${folder}/secret/a.txt`)
  const b = await trashed(request, 'assets', `${folder}/read/b.txt`)
  // The folders go, and with them the settings. They are made again without any.
  const secret = await trashed(request, 'folders', `${folder}/secret`)
  await trashed(request, 'folders', `${folder}/read`)

  for (const { id } of [a, b]) expect((await restore(request, id)).status()).toBe(200)

  const files = await listed(hers, folder, { recursive: true })
  expect(files.items.map(({ name, may }) => [name, may])).toEqual([['b.txt', ['view']]])

  // Joined with the folder that is there now, which becomes as strict as it was.
  await uploaded(request, `${folder}/secret`, 'later.txt')
  expect((await listed(hers, folder, { recursive: true })).total).toBe(2)
  expect((await restore(request, secret.id)).status()).toBe(200)
  expect((await listed(hers, folder, { recursive: true })).total).toBe(1)
})

test('merging a folder that an agent could view does not show it what is newer', async ({ request, program }) => {
  const folder = await newFolder(request)
  const { account, key } = await newAgent(request)
  const its = await program(key)
  const path = `${folder}/a`
  await createFolder(request, folder, 'a')
  await uploaded(request, path, 'old.txt')
  await allow(request, path, account, ['view'])
  const item = await trashed(request, 'folders', path)
  await createFolder(request, folder, 'a')
  await uploaded(request, path, 'new.txt')

  expect((await restore(request, item.id)).status()).toBe(200)

  expect((await listed(request, path)).total).toBe(2)
  expect((await listed(its, '/', { recursive: true })).items.map(({ name }) => name)).not.toContain('new.txt')
})

test('merging a folder that was hidden does not show what was in it', async ({ request, visitor }) => {
  const folder = await newFolder(request)
  const dana = await newAccount(request, 'Dana')
  const hers = await visitor({ name: dana.name, password })
  const path = `${folder}/a`
  await createFolder(request, folder, 'a')
  await createFolder(request, path, 'b')
  await uploaded(request, path, 'one.txt')
  await uploaded(request, `${path}/b`, 'two.txt')
  await attachToFolder(request, path, 'rules.md', 'secret')
  await allow(request, path, dana, [])
  const item = await trashed(request, 'folders', path)
  await createFolder(request, folder, 'a')
  await createFolder(request, path, 'b')
  expect((await hers.get('/api/folders', { params: { parent: path } })).status()).toBe(200)

  expect((await restore(request, item.id)).status()).toBe(200)

  expect((await listed(hers, folder, { recursive: true })).total).toBe(0)
  expect((await listed(request, folder, { recursive: true })).total).toBe(2)
  expect((await readFolderAttachment(hers, path, 'rules.md')).ok()).toBe(false)
})

test('says who deleted something', async ({ request }) => {
  const folder = await newFolder(request)
  await uploaded(request, folder, 'a.txt')
  expect((await trashed(request, 'assets', `${folder}/a.txt`)).deletedBy).toBe(owner.name)
  expect((await trashed(request, 'folders', folder)).deletedBy).toBe(owner.name)
})

test('keeps attachments through a rename, a move, the trash and a restore', async ({ request }) => {
  const folder = await newFolder(request)
  const path = `${folder}/a.docx`
  await uploaded(request, folder, 'a.docx')
  await attached(request, path, 'a.md', 'kept')
  await createFolder(request, folder, 'inner')
  const moved = await request.post('/api/assets/move', {
    params: { path },
    data: { folder: `${folder}/inner`, name: 'b.docx' },
  })
  expect(moved.status()).toBe(200)
  const now = `${folder}/inner/b.docx`
  expect(await (await readAttachment(request, now, 'a.md')).text()).toBe('kept')

  const { id } = await trashed(request, 'assets', now)
  expect((await restore(request, id)).status()).toBe(200)

  expect(await (await readAttachment(request, now, 'a.md')).text()).toBe('kept')
})

test('no longer finds text that was changed, deleted or put in the trash', async ({ request }) => {
  const folder = await newFolder(request)
  const path = `${folder}/a.docx`
  await uploaded(request, folder, 'a.docx')
  const [before, after] = [word(), word()]
  await attached(request, path, 'a.md', before)
  await attached(request, path, 'a.md', after)
  expect(await results(request, before)).toEqual([])
  expect(await results(request, after)).toHaveLength(1)

  await request.post('/api/assets/move', { params: { path }, data: { folder, name: 'b.docx' } })
  expect(await results(request, after)).toEqual([['b.docx', ['a.md']]])

  const { id } = await trashed(request, 'assets', `${folder}/b.docx`)
  expect(await results(request, after)).toEqual([])
  await restore(request, id)
  expect(await results(request, after)).toHaveLength(1)

  await request.delete('/api/assets/attachments', { params: { path: `${folder}/b.docx`, name: 'a.md' } })
  expect(await results(request, after)).toEqual([])
})

test('keeps the attachments of a folder through a rename, the trash and a restore', async ({ request }) => {
  const [folder, id] = [await newFolder(request), word()]
  await createFolder(request, folder, 'old')
  expect((await attachToFolder(request, `${folder}/old`, 'rules.md', id)).status()).toBe(200)
  const moved = await request.post('/api/folders/move', { params: { path: `${folder}/old` }, data: { folder, name: 'new' } })
  expect(moved.status()).toBe(200)
  expect(await results(request, id)).toEqual([['new', ['rules.md']]])

  const item = await trashed(request, 'folders', `${folder}/new`)
  expect(await results(request, id)).toEqual([])
  expect((await restore(request, item.id)).status()).toBe(200)

  expect(await (await readFolderAttachment(request, `${folder}/new`, 'rules.md')).text()).toBe(id)
  expect(await results(request, id)).toEqual([['new', ['rules.md']]])
})

test('keeps the attachments of both when a restored folder is merged, at every level', async ({ request }) => {
  const folder = await newFolder(request)
  const [path, id] = [`${folder}/a`, word()]
  const make = async (text: string) => {
    await createFolder(request, folder, 'a')
    await createFolder(request, path, 'b')
    for (const place of [path, `${path}/b`]) {
      expect((await attachToFolder(request, place, 'rules.md', `${text} ${id}`)).status()).toBe(200)
    }
  }
  await make('first')
  expect((await attachToFolder(request, path, 'only.md', 'x')).status()).toBe(200)
  const item = await trashed(request, 'folders', path)
  await make('second')

  const restored = await restore(request, item.id)

  expect(await restored.json()).toEqual({ path, left: [] })
  for (const place of [path, `${path}/b`]) {
    const read = async (name: string) => (await readFolderAttachment(request, place, name)).text()
    expect(await read('rules.md')).toBe(`second ${id}`)
    expect(await read('rules(1).md')).toBe(`first ${id}`)
  }
  expect(await (await readFolderAttachment(request, path, 'only.md')).text()).toBe('x')
  // The index knows it by its new name. They match equally well, so they can be in any order.
  expect((await results(request, id)).sort()).toEqual([
    ['a', ['rules(1).md', 'rules.md']],
    ['b', ['rules(1).md', 'rules.md']],
  ])
  expect((await trash(request)).some(({ id: left }) => left === item.id)).toBe(false)
})

test('restores nothing into a protected folder, until it is freed', async ({ request }) => {
  const folder = await newFolder(request)
  await uploaded(request, folder, 'a.txt')
  const file = await trashed(request, 'assets', `${folder}/a.txt`)
  // A folder that has to be created again on the way.
  await createFolder(request, folder, 'gone')
  await uploaded(request, `${folder}/gone`, 'b.txt')
  const lost = await trashed(request, 'assets', `${folder}/gone/b.txt`)
  await trashed(request, 'folders', `${folder}/gone`)
  await protectedNow(request, 'folder', folder)

  for (const { id } of [file, lost]) {
    await expectRefusal(await restore(request, id), 423, `"${folder}" is protected, with everything in it`)
  }
  expect((await listed(request, folder, { recursive: true })).total).toBe(0)

  await protect(request, 'folder', folder, false)
  for (const { id } of [file, lost]) expect((await restore(request, id)).status()).toBe(200)
  expect((await listed(request, folder, { recursive: true })).total).toBe(2)
})

test('merges nothing into a protected folder, and leaves all of it in the trash', async ({ request }) => {
  const folder = await newFolder(request)
  const path = `${folder}/a`
  await createFolder(request, folder, 'a')
  await createFolder(request, path, 'b')
  await uploaded(request, path, 'free.txt')
  expect((await attachToFolder(request, `${path}/b`, 'rules.md', 'old')).status()).toBe(200)
  const item = await trashed(request, 'folders', path)
  await createFolder(request, folder, 'a')
  await createFolder(request, path, 'b')
  await protectedNow(request, 'folder', `${path}/b`)

  await expectRefusal(await restore(request, item.id), 423, `"${path}/b" is protected, with everything in it`)

  expect((await listed(request, path, { recursive: true })).total).toBe(0)
  expect((await trash(request)).some(({ id }) => id === item.id)).toBe(true)
  await expectRefusal(await readFolderAttachment(request, `${path}/b`, 'rules.md'), 404, 'Attachment not found')
})

test('merges the attachments of a restored folder into one that has none', async ({ request }) => {
  const folder = await newFolder(request)
  await createFolder(request, folder, 'a')
  await attachToFolder(request, `${folder}/a`, 'rules.md', 'kept')
  const { id } = await trashed(request, 'folders', `${folder}/a`)
  await createFolder(request, folder, 'a')

  expect((await restore(request, id)).status()).toBe(200)

  expect(await (await readFolderAttachment(request, `${folder}/a`, 'rules.md')).text()).toBe('kept')
})

test('moves a deleted file to the trash, out of lists and searches', async ({ request }) => {
  const folder = await newFolder(request)
  const name = `${unique('gone')}.txt`
  await uploaded(request, folder, name)
  const before = Date.now()

  const item = await trashed(request, 'assets', `${folder}/${name}`)

  expect(item).toMatchObject({ kind: 'file', name, path: `${folder}/${name}` })
  expect(Math.abs(Date.parse(item.deleted) - before)).toBeLessThan(60_000)
  expect((await listed(request, folder)).total).toBe(0)
  const search = await request.get('/api/assets/search', { params: { q: name } })
  expect((await search.json()).total).toBe(0)
})

test('restores a file with its bytes, details and thumbnail', async ({ request }) => {
  const folder = await newFolder(request)
  const path = `${folder}/a.png`
  await uploadImage(request, folder, 'a.png')
  await saveMetadata(request, path, '{"title": "Team", "tags": ["brand"]}')
  const [original] = (await listed(request, folder)).items
  const { id } = await trashed(request, 'assets', path)

  expect((await restore(request, id)).status()).toBe(200)

  expect((await listed(request, folder)).items).toEqual([original])
  await expectThumbnailStatus(request, path, 'ready')
  expect((await request.get('/api/assets/thumbnail', { params: { path } })).status()).toBe(200)
  expect((await trash(request)).some((item) => item.id === id)).toBe(false)
  expect((await restore(request, id)).status()).toBe(404)
})

test('restores a folder with everything in it', async ({ request }) => {
  const folder = await newFolder(request)
  await createFolder(request, folder, 'inner')
  await uploaded(request, `${folder}/inner`, 'a.txt')

  const item = await trashed(request, 'folders', folder)
  expect(item).toMatchObject({ kind: 'folder', name: folder.slice(1) })
  expect((await list(request, folder)).status()).toBe(404)

  expect((await restore(request, item.id)).status()).toBe(200)
  const stored = await request.get('/api/assets/content', { params: { path: `${folder}/inner/a.txt` } })
  expect(await stored.body()).toEqual(text)
})

const contents = (request: APIRequestContext, id: string, path?: string) =>
  request.get(`/api/trash/${id}/contents`, { params: path === undefined ? {} : { path } })

test('lists what is in a deleted folder, one folder at a time', async ({ request }) => {
  const folder = await newFolder(request)
  await createFolder(request, folder, 'inner')
  await createFolder(request, folder, 'Empty')
  await uploaded(request, folder, 'b.txt')
  await uploaded(request, `${folder}/inner`, 'a.txt')
  await attachToFolder(request, folder, 'rules.md', 'x')
  const { id } = await trashed(request, 'folders', folder)

  const top = await contents(request, id)
  expect(top.status()).toBe(200)
  expect(await top.json()).toEqual([
    { name: 'Empty', kind: 'folder', path: `${folder}/Empty`, size: null, may: everything },
    { name: 'inner', kind: 'folder', path: `${folder}/inner`, size: null, may: everything },
    { name: 'b.txt', kind: 'file', path: `${folder}/b.txt`, size: text.length, may: everything },
  ])
  expect(await (await contents(request, id, folder)).json()).toEqual(await top.json())
  expect(await (await contents(request, id, `${folder}/inner`)).json()).toMatchObject([{ path: `${folder}/inner/a.txt` }])
  expect(await (await contents(request, id, `${folder}/Empty`)).json()).toEqual([])
})

test('lists nothing but folders of the deleted folder itself', async ({ request }) => {
  const folder = await newFolder(request)
  await uploaded(request, folder, 'a.txt')
  await uploaded(request, folder, 'b.txt')
  const file = await trashed(request, 'assets', `${folder}/b.txt`)
  const { id } = await trashed(request, 'folders', folder)

  for (const path of ['', '/', `${folder}/`, `${folder}/..`, `${folder}/../..`, `${folder}x`, `${folder}/gone`, `${folder}/a.txt`]) {
    await expectRefusal(await contents(request, id, path), 404, 'Folder not found')
  }
  await expectRefusal(await contents(request, file.id), 404, 'Folder not found')
  await expectRefusal(await contents(request, 'nothing'), 404, 'That is no longer in the trash')
})

test('leaves out what someone may not view in a deleted folder', async ({ request, visitor }) => {
  const folder = await newFolder(request)
  const dana = await newAccount(request, 'Dana')
  const hers = await visitor({ name: dana.name, password })
  await createFolder(request, folder, 'secret')
  await uploaded(request, `${folder}/secret`, 'inside.txt')
  await uploaded(request, folder, 'hidden.txt')
  await uploaded(request, folder, 'seen.txt')
  await allow(request, `${folder}/secret`, dana, [])
  await allow(request, `${folder}/hidden.txt`, dana, [])
  const { id } = await trashed(request, 'folders', folder)

  expect((await (await contents(hers, id)).json()).map(({ name }: { name: string }) => name)).toEqual(['seen.txt'])
  await expectRefusal(await contents(hers, id, `${folder}/secret`), 404, 'Folder not found')
  expect(await (await contents(request, id)).json()).toHaveLength(3)
})

const restorePart = (request: APIRequestContext, id: string, path: string) =>
  request.post(`/api/trash/${id}/restore`, { params: { path } })

test('restores one file out of a deleted folder, and then the rest', async ({ request }) => {
  const folder = await newFolder(request)
  const inner = `${folder}/inner`
  await createFolder(request, folder, 'inner')
  await uploadImage(request, inner, 'a.png')
  await saveMetadata(request, `${inner}/a.png`, '{"title":"Kept"}')
  await uploaded(request, inner, 'b.txt')
  await uploaded(request, folder, 'c.txt')
  const { id } = await trashed(request, 'folders', folder)

  const restored = await restorePart(request, id, `${inner}/a.png`)

  expect(restored.status()).toBe(200)
  expect(await restored.json()).toEqual({ path: `${inner}/a.png`, left: [] })
  const back = await listed(request, folder, { recursive: true })
  expect(back.items.map(({ path, title }) => [path, title])).toEqual([[`${inner}/a.png`, 'Kept']])
  expect(await (await contents(request, id, inner)).json()).toMatchObject([{ name: 'b.txt' }])
  await expectRefusal(await restorePart(request, id, `${inner}/a.png`), 404, 'That is no longer in the trash')

  // The rest joins what is there.
  expect(await (await restore(request, id)).json()).toEqual({ path: folder, left: [] })
  expect((await listed(request, folder, { recursive: true })).total).toBe(3)
  expect((await trash(request)).some((item) => item.id === id)).toBe(false)
})

test('restores a folder out of a deleted folder, joining one that is there', async ({ request }) => {
  const folder = await newFolder(request)
  const inner = `${folder}/inner`
  await createFolder(request, folder, 'inner')
  await uploaded(request, inner, 'a.txt')
  await uploaded(request, folder, 'stays.txt')
  const { id } = await trashed(request, 'folders', folder)
  await createFolder(request, '/', folder.slice(1))
  await createFolder(request, folder, 'inner')
  await uploaded(request, inner, 'a.txt')

  expect(await (await restorePart(request, id, inner)).json()).toEqual({ path: inner, left: [] })

  expect((await listed(request, inner)).items.map(({ name }) => name).sort()).toEqual(['a(1).txt', 'a.txt'])
  expect(await (await contents(request, id)).json()).toMatchObject([{ name: 'stays.txt' }])
})

test('restores part of a deleted folder only for who may, and lets nobody do more than before', async ({ request, visitor }) => {
  const folder = await newFolder(request)
  const dana = await newAccount(request, 'Dana')
  const hers = await visitor({ name: dana.name, password })
  for (const name of ['hidden', 'seen', 'edited']) await uploaded(request, folder, `${name}.txt`)
  await allow(request, folder, dana, ['view'])
  await allow(request, `${folder}/hidden.txt`, dana, [])
  await allow(request, `${folder}/edited.txt`, dana, ['view', 'edit'])
  const { id } = await trashed(request, 'folders', folder)

  const may = (await (await contents(hers, id)).json()).map((item: { name: string; may: string[] }) => [item.name, item.may])
  expect(may).toEqual([['edited.txt', ['view', 'edit']], ['seen.txt', ['view']]])
  await expectRefusal(await restorePart(hers, id, `${folder}/hidden.txt`), 404, 'That is no longer in the trash')
  await expectRefusal(await restorePart(hers, id, `${folder}/seen.txt`), 403, `You may not change "${folder}/seen.txt"`)
  await expectRefusal(await restorePart(request, id, `${folder}/../x`), 404, 'That is no longer in the trash')

  for (const name of ['hidden', 'seen']) {
    expect((await restorePart(request, id, `${folder}/${name}.txt`)).status()).toBe(200)
  }
  // The folder was made again without its settings, but they still count for what was in it.
  expect((await listed(hers, folder)).items.map(({ name, may }) => [name, may])).toEqual([['seen.txt', ['view']]])
})

test('see in the page what is in a deleted folder', async ({ page, request }) => {
  const folder = await newFolder(request, 'binned')
  const long = 'a_file_with_a_very_long_name_and_no_spaces_in_it_at_all.txt'
  await createFolder(request, folder, 'inner')
  await uploaded(request, folder, long)
  await uploaded(request, `${folder}/inner`, 'deep.txt')
  await trashed(request, 'folders', folder)
  await page.goto('/')
  await page.getByRole('button', { name: 'Trash', exact: true }).click()

  const button = page.getByRole('button', { name: `Contents of ${folder.slice(1)}`, exact: true })
  await button.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByText(long)).toBeVisible()
  await page.getByRole('button', { name: 'Contents of inner', exact: true }).click()
  await expect(page.getByText('deep.txt')).toBeVisible()
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme })
    for (const width of [1280, 360]) {
      await page.setViewportSize({ width, height: 800 })
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
      ).toBe(0)
      await button.scrollIntoViewIfNeeded()
      await page.screenshot({ path: `../_temporary/playwright/trash-contents-${width}-${scheme}.png`, fullPage: true })
    }
  }

  // On a narrow window the details are under each other, and no word is broken.
  const row = page.getByRole('row').filter({ has: button })
  const boxes = await Promise.all(
    [button, row.getByText('Was in'), row.getByRole('button', { name: /^Restore/ })].map((part) => part.boundingBox()),
  )
  expect(boxes[1]!.y).toBeGreaterThan(boxes[0]!.y)
  expect(boxes[2]!.y).toBeGreaterThan(boxes[1]!.y)
  for (const index of [0, 2]) expect(boxes[index]!.height).toBeLessThan(40)

  await page.getByRole('button', { name: 'Restore deep.txt', exact: true }).click()
  await expect(page.getByText(`Restored ${folder}/inner/deep.txt`)).toBeVisible()
  await expect(page.getByText('This folder is empty')).toBeVisible()
  await expect(page.getByText(long)).toBeVisible()
  expect((await listed(request, `${folder}/inner`)).total).toBe(1)

  await button.click()
  await expect(page.getByText(long)).toBeHidden()
})

test('keeps files with the same path apart, latest first', async ({ request }) => {
  const folder = await newFolder(request)
  const path = `${folder}/a.txt`
  await uploaded(request, folder, 'a.txt', Buffer.from('first'))
  await trashed(request, 'assets', path)
  await uploaded(request, folder, 'a.txt', Buffer.from('second'))
  await trashed(request, 'assets', path)

  const [latest, earlier] = (await trash(request)).filter((item) => item.path === path)
  expect((await restore(request, latest.id)).status()).toBe(200)

  const stored = await request.get('/api/assets/content', { params: { path } })
  expect((await stored.body()).toString()).toBe('second')
  const second = await restore(request, earlier.id)
  expect(await second.json()).toEqual({ path: `${folder}/a(1).txt`, left: [] })
  const numbered = await request.get('/api/assets/content', { params: { path: `${folder}/a(1).txt` } })
  expect((await numbered.body()).toString()).toBe('first')
})

/** Uploads a file and deletes it, and returns its name in the trash. */
async function trashedName(request: APIRequestContext, folder: string, name: string) {
  await uploaded(request, folder, name)
  return (await trashed(request, 'assets', `${folder}/${name}`)).name
}

test('numbers files in the trash that had the same path, until they are restored', async ({ request }) => {
  const folder = await newFolder(request)
  expect(await trashedName(request, folder, 'logo.jpg')).toBe('logo.jpg')
  expect(await trashedName(request, folder, 'logo.jpg')).toBe('logo(1).jpg')
  expect(await trashedName(request, folder, 'logo.jpg')).toBe('logo(2).jpg')

  const items = (await trash(request)).filter((item) => item.path === `${folder}/logo.jpg`)
  expect(items.map((item) => item.name)).toEqual(['logo(2).jpg', 'logo(1).jpg', 'logo.jpg'])
  expect((await restore(request, items[1].id)).status()).toBe(200)

  // It has its own name again, and its number is free for the next one.
  expect((await listed(request, folder)).items.map((item) => item.name)).toEqual(['logo.jpg'])
  expect((await trashed(request, 'assets', `${folder}/logo.jpg`)).name).toBe('logo(1).jpg')
})

test('does not number files with the same name from different folders', async ({ request }) => {
  const [first, second] = [await newFolder(request), await newFolder(request)]

  expect(await trashedName(request, first, 'logo.jpg')).toBe('logo.jpg')
  expect(await trashedName(request, second, 'logo.jpg')).toBe('logo.jpg')
})

test('skips a number that a file really has in its name', async ({ request }) => {
  const folder = await newFolder(request)
  await trashedName(request, folder, 'logo(1).jpg')
  await trashedName(request, folder, 'logo.jpg')

  expect(await trashedName(request, folder, 'logo.jpg')).toBe('logo(2).jpg')
})

test('numbers folders after the whole name', async ({ request }) => {
  const folder = await newFolder(request)
  const names: string[] = []
  for (let count = 0; count < 2; count++) {
    await createFolder(request, folder, 'v1.0')
    names.push((await trashed(request, 'folders', `${folder}/v1.0`)).name)
  }

  expect(names).toEqual(['v1.0', 'v1.0(1)'])
})

test('recreates only the missing folders when restoring a file', async ({ request }) => {
  const top = await newFolder(request)
  const middle = `${top}/middle`
  const inner = `${middle}/inner`
  await createFolder(request, top, 'middle')
  await createFolder(request, middle, 'inner')
  await createFolder(request, middle, 'sibling')
  await uploaded(request, inner, 'wanted.txt')
  await uploaded(request, inner, 'other.txt')
  await uploaded(request, middle, 'above.txt')
  const file = await trashed(request, 'assets', `${inner}/wanted.txt`)
  const folder = await trashed(request, 'folders', middle)

  expect((await restore(request, file.id)).status()).toBe(200)

  // The file is back in its place, and nothing else came with it.
  const files = await listed(request, top, { recursive: true })
  expect(files.items.map((item) => item.path)).toEqual([`${inner}/wanted.txt`])
  const folders = await request.get('/api/folders', { params: { parent: middle } })
  expect(await folders.json()).toEqual([{ name: 'inner', path: inner, protectedBy: null, may: everything, hasFolders: false }])

  // The rest is still in the trash, and joins the recreated folders when restored.
  expect((await trash(request)).some((item) => item.id === folder.id)).toBe(true)
  const rest = await restore(request, folder.id)
  expect(rest.status()).toBe(200)
  expect(await rest.json()).toEqual({ path: middle, left: [] })
  const all = await listed(request, top, { recursive: true })
  expect(all.items.map((item) => item.path)).toEqual([
    `${middle}/above.txt`,
    `${inner}/other.txt`,
    `${inner}/wanted.txt`,
  ])
  const both = await request.get('/api/folders', { params: { parent: middle } })
  expect((await both.json()).map((item: { name: string }) => item.name)).toEqual(['inner', 'sibling'])
  expect((await trash(request)).some((item) => item.id === folder.id)).toBe(false)
})

test('merges a restored folder, numbering files whose names are taken', async ({ request }) => {
  const top = await newFolder(request)
  await createFolder(request, top, 'inner')
  await uploaded(request, top, 'free.txt')
  await uploaded(request, `${top}/inner`, 'taken.txt', Buffer.from('old'))
  await createFolder(request, top, 'kind')
  await uploaded(request, `${top}/kind`, 'inside.txt')
  const folder = await trashed(request, 'folders', top)
  await createFolder(request, '/', top.slice(1))
  await createFolder(request, top, 'inner')
  await uploaded(request, `${top}/inner`, 'taken.txt', Buffer.from('new'))
  await uploaded(request, top, 'kind')
  const taken = { params: { path: `${top}/inner/taken.txt` } }

  const merged = await restore(request, folder.id)

  expect(merged.status()).toBe(200)
  // A folder is not numbered, so it stays in the trash when a file has its name.
  expect(await merged.json()).toEqual({ path: top, left: [`${top}/kind`] })
  expect((await listed(request, top)).items.map((item) => item.name)).toEqual(['free.txt', 'kind'])
  expect((await listed(request, `${top}/inner`)).items.map((item) => item.name)).toEqual([
    'taken(1).txt',
    'taken.txt',
  ])
  expect((await (await request.get('/api/assets/content', taken)).body()).toString()).toBe('new')

  // What was left can be restored once its name is free.
  await trashed(request, 'assets', `${top}/kind`)
  expect(await (await restore(request, folder.id)).json()).toEqual({ path: top, left: [] })
  expect((await listed(request, `${top}/kind`)).total).toBe(1)
  expect((await trash(request)).some((item) => item.id === folder.id)).toBe(false)
})

test('recreates the missing folders when restoring a folder', async ({ request }) => {
  const top = await newFolder(request)
  await createFolder(request, top, 'inner')
  await uploaded(request, `${top}/inner`, 'a.txt')
  const inner = await trashed(request, 'folders', `${top}/inner`)
  await trashed(request, 'folders', top)

  expect((await restore(request, inner.id)).status()).toBe(200)

  expect((await listed(request, `${top}/inner`)).total).toBe(1)
})

test('does not restore when a file has taken the place of a missing folder', async ({ request }) => {
  const top = await newFolder(request)
  await createFolder(request, top, 'place')
  await createFolder(request, `${top}/place`, 'inner')
  await uploaded(request, `${top}/place/inner`, 'a.txt')
  const file = await trashed(request, 'assets', `${top}/place/inner/a.txt`)
  await trashed(request, 'folders', `${top}/place`)
  await uploaded(request, top, 'place')

  await expectRefusal(
    await restore(request, file.id),
    409,
    `The folder ${top}/place cannot be recreated, as a file now has that name`,
  )

  expect((await trash(request)).some((item) => item.id === file.id)).toBe(true)
})

test('deletes one item for good', async ({ request }) => {
  const folder = await newFolder(request)
  await uploaded(request, folder, 'a.txt')
  await uploaded(request, folder, 'b.txt')
  const a = await trashed(request, 'assets', `${folder}/a.txt`)
  const b = await trashed(request, 'assets', `${folder}/b.txt`)

  expect((await request.delete(`/api/trash/${a.id}`)).status()).toBe(204)

  await expectRefusal(await restore(request, a.id), 404, 'That is no longer in the trash')
  expect((await request.delete(`/api/trash/${a.id}`)).status()).toBe(404)
  expect((await restore(request, b.id)).status()).toBe(200)
})

for (const id of ['nothing', '00000000-0000-0000-0000-000000000000', '..', '*']) {
  test(`finds nothing in the trash under "${id}"`, async ({ request }) => {
    expect((await restore(request, encodeURIComponent(id))).ok()).toBe(false)
    if (id !== '..') expect((await request.delete(`/api/trash/${encodeURIComponent(id)}`)).status()).toBe(404)
  })
}

test('empties the trash', async ({ request }) => {
  const folder = await newFolder(request)
  await uploaded(request, folder, 'a.txt')
  await uploaded(request, folder, 'keep.txt')
  const item = await trashed(request, 'assets', `${folder}/a.txt`)

  expect((await request.delete('/api/trash')).status()).toBe(204)

  expect((await trash(request)).some(({ id }) => id === item.id)).toBe(false)
  expect((await listed(request, folder)).items.map(({ name }) => name)).toEqual(['keep.txt'])
})

test('delete a file in the page, restore it, then delete it forever', async ({ page, request }) => {
  const folder = await newFolder(request, 'bin')
  const name = `${unique('page')}.txt`
  await uploaded(request, folder, name)
  const asked: string[] = []
  const folderButton = page.getByRole('button', { name: folder.slice(1), exact: true })
  const deleteFile = async () => {
    await page.getByRole('button', { name, exact: true }).click()
    await page.getByRole('button', { name: 'Delete file' }).click()
    asked.push(await answer(page, 'Move to trash'))
    await expect(page.getByText('No files yet')).toBeVisible()
    await page.getByRole('button', { name: 'Trash', exact: true }).click()
  }
  await page.goto('/')
  await folderButton.click()

  await deleteFile()
  const row = page.getByRole('row', { name })
  await expect(row.getByRole('cell', { name: folder, exact: true })).toBeVisible()
  await page.setViewportSize({ width: 360, height: 800 })
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
  ).toBe(0)
  await page.screenshot({ path: '../_temporary/playwright/trash-narrow.png' })
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.screenshot({ path: '../_temporary/playwright/trash-wide.png' })
  await page.getByRole('button', { name: `Restore ${name}` }).click()
  await expect(row).toBeHidden()

  await page.getByRole('button', { name: 'Back to files' }).click()
  await deleteFile()
  await page.getByRole('button', { name: `Delete ${name} forever` }).click()
  asked.push(await answer(page, 'Delete forever'))
  await expect(row).toBeHidden()
  expect(asked).toEqual([
    `Move "${name}" to the trash?`,
    `Move "${name}" to the trash?`,
    `Delete "${name}" forever? This cannot be undone.`,
  ])
  expect((await trash(request)).some((item) => item.name === name)).toBe(false)
})
