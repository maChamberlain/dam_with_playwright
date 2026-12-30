import { expect, test, type APIRequestContext, type APIResponse } from '../test.ts'
import {
  attach,
  attached,
  attachToFolder,
  createFolder,
  expectRefusal,
  listed,
  newFolder,
  protect,
  protectedNow,
  readAttachment,
  saveMetadata,
  upload,
  uploaded,
  uploadImage,
  everything,
} from './client.ts'

// What happens to protected content and the trash is in trash.spec.ts.

let folder: string

test.beforeEach(async ({ request }) => {
  folder = await newFolder(request, 'protect')
})

const replace = (request: APIRequestContext, path: string) =>
  request.put('/api/assets/content', {
    params: { path },
    multipart: { file: { name: 'x', mimeType: 'text/plain', buffer: Buffer.from('changed') } },
  })
const move = (request: APIRequestContext, kind: 'assets' | 'folders', path: string, to: string, name: string) =>
  request.post(`/api/${kind}/move`, { params: { path }, data: { folder: to, name } })
const removeFolder = (request: APIRequestContext, path: string) =>
  request.delete('/api/folders', { params: { path, recursive: true } })
const read = async (request: APIRequestContext, path: string) =>
  (await request.get('/api/assets/content', { params: { path } })).text()

/** Every way to change a file. */
const changes = (request: APIRequestContext, path: string): Record<string, () => Promise<APIResponse>> => ({
  replace: () => replace(request, path),
  describe: () => saveMetadata(request, path, '{"title":"changed"}'),
  rename: () => move(request, 'assets', path, folder, 'other.txt'),
  move: () => move(request, 'assets', path, '/', 'other.txt'),
  delete: () => request.delete('/api/assets', { params: { path } }),
  'add an attachment': () => attach(request, path, 'new.md', 'x'),
  'change an attachment': () => attach(request, path, 'rules.md', 'changed'),
  'delete an attachment': () =>
    request.delete('/api/assets/attachments', { params: { path, name: 'rules.md' } }),
})

test('a protected file cannot change in any way, until it is freed', async ({ request }) => {
  const path = `${folder}/a.txt`
  expect((await uploaded(request, folder, 'a.txt')).protectedBy).toBeNull()
  await attached(request, path, 'rules.md', 'keep')

  const response = await protect(request, 'file', path)

  expect(response.status()).toBe(200)
  expect(await response.json()).toMatchObject({ path, protectedBy: path })
  const [before] = (await listed(request, folder)).items
  expect(before.protectedBy).toBe(path)
  for (const [name, change] of Object.entries(changes(request, path))) {
    await test.step(name, async () => {
      await expectRefusal(await change(), 423, `"${path}" is protected`)
    })
  }
  expect((await listed(request, folder)).items).toEqual([before])
  expect(await read(request, path)).toBe('hello')
  expect(await (await readAttachment(request, path, 'rules.md')).text()).toBe('keep')

  expect(await (await protect(request, 'file', path, false)).json()).toMatchObject({ protectedBy: null })
  expect((await replace(request, path)).status()).toBe(200)
  expect((await request.delete('/api/assets', { params: { path } })).status()).toBe(200)
})

test('a protected folder protects everything inside it, and takes nothing new', async ({ request }) => {
  await createFolder(request, folder, 'inner')
  const inner = `${folder}/inner`
  const path = `${inner}/a.txt`
  await uploaded(request, inner, 'a.txt')
  await attached(request, path, 'rules.md', 'keep')
  await attachToFolder(request, inner, 'house.md', 'keep')
  const other = await newFolder(request, 'other')
  await uploaded(request, other, 'b.txt')
  await createFolder(request, other, 'c')

  const response = await protect(request, 'folder', folder)

  expect(response.status()).toBe(200)
  expect(await response.json()).toEqual({ name: folder.slice(1), path: folder, protectedBy: folder, may: everything, hasFolders: true })
  const folders = await (await request.get('/api/folders', { params: { parent: folder } })).json()
  expect(folders).toEqual([{ name: 'inner', path: inner, protectedBy: folder, may: everything, hasFolders: false }])
  expect((await listed(request, inner)).items[0].protectedBy).toBe(folder)
  const refused = {
    ...changes(request, path),
    upload: () => upload(request, inner, 'new.txt'),
    'create a folder': () => createFolder(request, inner, 'new'),
    'move a file in': () => move(request, 'assets', `${other}/b.txt`, inner, 'b.txt'),
    'move a folder in': () => move(request, 'folders', `${other}/c`, inner, 'c'),
    'rename the folder': () => move(request, 'folders', folder, '/', 'changed'),
    'move a folder inside': () => move(request, 'folders', inner, other, 'inner'),
    'delete the folder': () => removeFolder(request, folder),
    'delete a folder inside': () => removeFolder(request, inner),
    'attach to the folder': () => attachToFolder(request, folder, 'new.md', 'x'),
    'change what is attached inside': () => attachToFolder(request, inner, 'house.md', 'x'),
    'delete what is attached inside': () =>
      request.delete('/api/folders/attachments', { params: { path: inner, name: 'house.md' } }),
  }
  for (const [name, change] of Object.entries(refused)) {
    await test.step(name, async () => {
      await expectRefusal(await change(), 423, `"${folder}" is protected, with everything in it`)
    })
  }
  expect((await listed(request, inner)).total).toBe(1)

  expect((await protect(request, 'folder', folder, false)).status()).toBe(200)
  expect((await upload(request, inner, 'new.txt')).status()).toBe(201)
})

test('what a folder protects is freed at the folder only', async ({ request }) => {
  await uploaded(request, folder, 'a.txt')
  await protectedNow(request, 'file', `${folder}/a.txt`)
  await protectedNow(request, 'folder', folder)

  await expectRefusal(
    await protect(request, 'file', `${folder}/a.txt`, false),
    423,
    `"${folder}" is protected, with everything in it`,
  )

  // Its own protection is still there afterwards.
  await protect(request, 'folder', folder, false)
  expect((await listed(request, folder)).items[0].protectedBy).toBe(`${folder}/a.txt`)
})

test('a folder with something protected in it stays where it is', async ({ request }) => {
  await createFolder(request, folder, 'inner')
  await uploaded(request, `${folder}/inner`, 'a.txt')
  await uploaded(request, folder, 'free.txt')
  const path = `${folder}/inner/a.txt`
  await protectedNow(request, 'file', path)

  const detail = `"${path}" is protected, so its folder cannot be moved, renamed or deleted`
  await expectRefusal(await move(request, 'folders', folder, '/', 'changed'), 423, detail)
  await expectRefusal(await removeFolder(request, folder), 423, detail)

  // Everything else in it is as free as before.
  expect((await upload(request, `${folder}/inner`, 'new.txt')).status()).toBe(201)
  expect((await request.delete('/api/assets', { params: { path: `${folder}/free.txt` } })).status()).toBe(200)
})

test('protected content can be seen, found, downloaded and has its rules', async ({ request }) => {
  await uploadImage(request, folder, 'logo.png')
  const path = `${folder}/logo.png`
  await attached(request, path, 'rules.md', 'keep')
  await protectedNow(request, 'folder', folder)

  const params = { path }
  expect((await request.get('/api/assets/content', { params })).status()).toBe(200)
  expect((await request.get('/api/assets/thumbnail', { params })).status()).toBe(200)
  expect(await (await request.get('/api/assets/attachments/applying', { params })).json()).toHaveLength(1)
  await uploaded(request, '/', `${folder.slice(1)}.txt`)
  await protectedNow(request, 'file', `${folder}.txt`)
  const found = await request.get('/api/assets/search', { params: { q: folder.slice(1) } })
  expect((await found.json()).items[0].protectedBy).toBe(`${folder}.txt`)
})

test('says whether a folder is protected, and by what', async ({ request }) => {
  await createFolder(request, folder, 'inner')
  const ask = async (path: string) =>
    (await request.get('/api/folders/protection', { params: { path } })).json()
  expect(await ask(folder)).toEqual({ protectedBy: null, may: everything })
  expect(await ask('/')).toEqual({ protectedBy: null, may: everything })

  await protectedNow(request, 'folder', folder)

  expect(await ask(folder)).toEqual({ protectedBy: folder, may: everything })
  expect(await ask(`${folder}/inner`)).toEqual({ protectedBy: folder, may: everything })
})

test('refuses what cannot be protected', async ({ request }) => {
  await uploaded(request, folder, 'a.txt')
  await expectRefusal(await protect(request, 'folder', '/'), 400, 'All assets cannot be protected')
  await expectRefusal(await protect(request, 'file', `${folder}/missing`), 404, 'File not found')
  await expectRefusal(await protect(request, 'folder', `${folder}/a.txt`), 404, 'Folder not found')
  const nothing = await request.put('/api/assets/protection', { params: { path: `${folder}/a.txt` }, data: {} })
  await expectRefusal(nothing, 400, 'Say whether it is protected: true or false')
})

test('protecting twice, or freeing what is free, changes nothing', async ({ request }) => {
  await uploaded(request, folder, 'a.txt')
  const path = `${folder}/a.txt`
  expect((await protect(request, 'file', path, false)).status()).toBe(200)
  await protectedNow(request, 'file', path)
  await protectedNow(request, 'file', path)
  expect((await protect(request, 'file', path, false)).status()).toBe(200)
  expect((await listed(request, folder)).items[0].protectedBy).toBeNull()
})
