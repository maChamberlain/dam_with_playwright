import { expect, owner, test, type APIRequestContext, type APIResponse } from '../test.ts'
import {
  allow,
  attach,
  attachToFolder,
  createFolder,
  everything,
  expectRefusal,
  list,
  listed,
  newAccount,
  newFolder,
  password,
  protect,
  protectedNow,
  readAttachment,
  readFolderAttachment,
  saveMetadata,
  unique,
  upload,
  uploaded,
  uploadImage,
  word,
  type Account,
  type Permission,
} from './client.ts'

// What the rules answer is in PermissionRulesTest. This is about every request asking them. The trash is in
// trash.spec.ts.

let folder: string
let dana: Account
/** Signed in as Dana, a general user. The request of each test is the owner's. */
let hers: APIRequestContext

test.beforeEach(async ({ request, visitor }) => {
  folder = await newFolder(request, 'perm')
  dana = await newAccount(request, 'Dana')
  hers = await visitor({ name: dana.name, password })
})

const move = (who: APIRequestContext, kind: 'assets' | 'folders', path: string, to: string, name: string) =>
  who.post(`/api/${kind}/move`, { params: { path }, data: { folder: to, name } })
const replace = (who: APIRequestContext, path: string) =>
  who.put('/api/assets/content', {
    params: { path },
    multipart: { file: { name: 'x', mimeType: 'text/plain', buffer: Buffer.from('changed') } },
  })
const removeFile = (who: APIRequestContext, path: string) => who.delete('/api/assets', { params: { path } })
const removeFolder = (who: APIRequestContext, path: string) =>
  who.delete('/api/folders', { params: { path, recursive: true } })
const foldersIn = async (who: APIRequestContext, parent: string): Promise<{ name: string; may: Permission[] }[]> =>
  (await who.get('/api/folders', { params: { parent } })).json()
const search = async (who: APIRequestContext, q: string) => {
  const { items, total, folders } = await (await who.get('/api/assets/search', { params: { q } })).json()
  return { files: items.map(({ path }: { path: string }) => path), total, folders: folders.length }
}
const permissions = (who: APIRequestContext, path: string) => who.get('/api/permissions', { params: { path } })

/** Every request on a file or folder, by the permission that it needs. */
const requests = (who: APIRequestContext, top: string): [Permission, string, () => Promise<APIResponse>][] => {
  const file = `${top}/a.png`
  const ask = (url: string, path: string, extra = {}) => who.get(url, { params: { path, ...extra } })
  return [
    ['view', 'list the files', () => list(who, top)],
    ['view', 'download', () => ask('/api/assets/content', file)],
    ['view', 'thumbnail', () => ask('/api/assets/thumbnail', file)],
    ['view', 'list attachments', () => ask('/api/assets/attachments', file)],
    ['view', 'read an attachment', () => readAttachment(who, file, 'a.md')],
    ['view', 'everything that counts', () => ask('/api/assets/attachments/applying', file)],
    ['view', 'list folder attachments', () => ask('/api/folders/attachments', top)],
    ['view', 'read a folder attachment', () => readFolderAttachment(who, top, 'a.md')],
    ['view', 'list the folders', () => who.get('/api/folders', { params: { parent: top } })],
    ['view', 'what protects the folder', () => ask('/api/folders/protection', top)],
    ['attach', 'attach', () => attach(who, file, 'b.md', 'x')],
    ['attach', 'delete an attachment', () => who.delete('/api/assets/attachments', { params: { path: file, name: 'b.md' } })],
    ['attach', 'attach to the folder', () => attachToFolder(who, top, 'b.md', 'x')],
    ['attach', 'delete a folder attachment', () => who.delete('/api/folders/attachments', { params: { path: top, name: 'b.md' } })],
    ['protect', 'protect', () => protect(who, 'file', file)],
    ['protect', 'free', () => protect(who, 'file', file, false)],
    ['protect', 'protect the folder', () => protect(who, 'folder', top)],
    ['protect', 'free the folder', () => protect(who, 'folder', top, false)],
    ['edit', 'describe', () => saveMetadata(who, file, '{"title":"x"}')],
    ['edit', 'replace', () => replace(who, file)],
    ['edit', 'rename', () => move(who, 'assets', file, top, 'a.png')],
    ['edit', 'upload', () => upload(who, top, 'new.txt')],
    ['edit', 'create a folder', () => createFolder(who, top, 'new')],
    ['edit', 'move a folder inside', () => move(who, 'folders', `${top}/inner`, top, 'inner')],
    ['edit', 'delete a file', () => removeFile(who, `${top}/b.txt`)],
    ['edit', 'delete a folder', () => removeFolder(who, `${top}/inner`)],
  ]
}

async function fill(request: APIRequestContext) {
  await uploadImage(request, folder, 'a.png')
  await uploaded(request, folder, 'b.txt')
  await createFolder(request, folder, 'inner')
  await attach(request, `${folder}/a.png`, 'a.md', 'x')
  await attachToFolder(request, folder, 'a.md', 'x')
}

for (const given of [[], ['view'], ['view', 'edit'], ['view', 'attach'], ['view', 'protect'], everything] as Permission[][]) {
  test(`with ${given.join(' and ') || 'no permission'}, every request asks for the right one`, async ({ request }) => {
    await fill(request)
    await allow(request, folder, dana, given)

    for (const [needed, name, send] of requests(hers, folder)) {
      await test.step(name, async () => {
        // The delete of an attachment that was refused before finds nothing, which is also not a refusal.
        const response = await send()
        if (given.includes(needed)) expect(response.ok(), await response.text()).toBe(true)
        // What someone may not view is not there for them.
        else expect(response.status()).toBe(given.includes('view') ? 403 : 404)
      })
    }
    if (given.includes('view')) expect((await listed(hers, folder)).items[0].may).toEqual(given)
    if (!given.includes('edit')) expect((await listed(request, folder)).total).toBe(2)
  })
}

test('says that a folder has folders in it only if they may be seen, or lead to something', async ({ request }) => {
  await createFolder(request, folder, 'outer')
  await createFolder(request, `${folder}/outer`, 'hidden')
  await createFolder(request, `${folder}/outer/hidden`, 'open')
  const outer = async (who: APIRequestContext) =>
    (await (await who.get('/api/folders', { params: { parent: folder } })).json())[0].hasFolders

  await allow(request, `${folder}/outer/hidden`, dana, [])
  expect(await outer(hers)).toBe(false)
  expect(await outer(request)).toBe(true)

  await allow(request, `${folder}/outer/hidden/open`, dana, ['view'])
  expect(await outer(hers)).toBe(true)
})

test('says what is not allowed', async ({ request }) => {
  await fill(request)
  await allow(request, folder, dana, ['view'])
  const path = `${folder}/a.png`
  await expectRefusal(await replace(hers, path), 403, `You may not change "${path}"`)
  await expectRefusal(await upload(hers, folder, 'x.txt'), 403, `You may not change "${folder}"`)
  await expectRefusal(await attach(hers, path, 'b.md', 'x'), 403, `You may not change what is attached to "${path}"`)
  await expectRefusal(await protect(hers, 'file', path), 403, `You may not protect or free "${path}"`)
  // That it is also protected comes second.
  await protectedNow(request, 'file', path)
  await expectRefusal(await replace(hers, path), 403, `You may not change "${path}"`)
})

test('what someone may not view is in no list, total or search', async ({ request }) => {
  const id = word()
  const hidden = `${folder}/hidden`
  await createFolder(request, folder, 'hidden')
  await uploaded(request, hidden, `${id}.txt`)
  await attach(request, `${hidden}/${id}.txt`, 'a.md', `file ${id}`)
  await attachToFolder(request, hidden, 'a.md', `folder ${id}`)
  await uploaded(request, folder, `open-${id}.txt`)
  expect(await search(hers, id)).toEqual({ files: [`${folder}/open-${id}.txt`, `${hidden}/${id}.txt`], total: 2, folders: 1 })

  await allow(request, hidden, dana, [])

  expect(await search(hers, id)).toEqual({ files: [`${folder}/open-${id}.txt`], total: 1, folders: 0 })
  expect((await listed(hers, folder, { recursive: true })).total).toBe(1)
  expect(await foldersIn(hers, folder)).toEqual([])
  await expectRefusal(await list(hers, hidden), 404, 'Folder not found')
  expect((await search(request, id)).total).toBe(2)
})

test('the closest setting counts, also on a single file, and at once', async ({ request }) => {
  await createFolder(request, folder, 'inner')
  await uploaded(request, `${folder}/inner`, 'a.txt')
  await uploaded(request, `${folder}/inner`, 'b.txt')
  const [a, b] = [`${folder}/inner/a.txt`, `${folder}/inner/b.txt`]
  await allow(request, folder, dana, ['view'])
  await allow(request, `${folder}/inner`, dana, ['view', 'edit'])
  await allow(request, a, dana, ['view'])

  expect((await replace(hers, a)).status()).toBe(403)
  expect((await replace(hers, b)).status()).toBe(200)
  expect((await upload(hers, folder, 'c.txt')).status()).toBe(403)
  expect((await listed(hers, folder, { recursive: true })).items.map(({ may }) => may)).toEqual([['view'], ['view', 'edit']])
})

test('folders on the way to something allowed show only their name', async ({ request }) => {
  const [middle, deep] = [`${folder}/middle`, `${folder}/middle/deep`]
  await createFolder(request, folder, 'middle')
  await createFolder(request, middle, 'deep')
  await createFolder(request, middle, 'other')
  await uploaded(request, middle, 'secret.txt')
  await uploaded(request, deep, 'a.txt')
  await attachToFolder(request, middle, 'rules.md', 'Use British spelling')
  await allow(request, folder, dana, [])
  await allow(request, deep, dana, ['view'])

  expect(await foldersIn(hers, folder)).toEqual([{ name: 'middle', path: middle, protectedBy: null, may: [], hasFolders: true }])
  expect((await foldersIn(hers, middle)).map(({ name }) => name)).toEqual(['deep'])
  expect((await listed(hers, middle)).total).toBe(0)
  expect((await listed(hers, deep)).total).toBe(1)
  await expectRefusal(await readFolderAttachment(hers, middle, 'rules.md'), 403, `You may not view what is in "${middle}"`)
  await expectRefusal(await upload(hers, middle, 'x.txt'), 403, `You may not change "${middle}"`)
  expect((await list(hers, `${middle}/other`)).status()).toBe(404)

  // The rules count for the file, so whoever may view it gets them.
  const params = { path: `${deep}/a.txt`, text: true }
  const applying = await (await hers.get('/api/assets/attachments/applying', { params })).json()
  expect(applying).toMatchObject([{ from: middle, text: 'Use British spelling' }])
})

test('a single file can be opened up in a folder that cannot be viewed', async ({ request }) => {
  await uploaded(request, folder, 'a.txt')
  await uploaded(request, folder, 'secret.txt')
  await allow(request, folder, dana, [])
  await allow(request, `${folder}/a.txt`, dana, ['view'])
  expect((await listed(hers, folder)).items.map(({ name }) => name)).toEqual(['a.txt'])
  expect((await hers.get('/api/assets/content', { params: { path: `${folder}/secret.txt` } })).status()).toBe(404)
})

test('a move needs edit in both places, and takes settings along', async ({ request }) => {
  const there = await newFolder(request, 'there')
  await uploaded(request, folder, 'a.txt')
  await uploaded(request, folder, 'b.txt')
  await allow(request, `${folder}/b.txt`, dana, ['view', 'edit'])
  await allow(request, there, dana, ['view'])

  await expectRefusal(await move(hers, 'assets', `${folder}/a.txt`, there, 'a.txt'), 403, `You may not change "${there}"`)
  await allow(request, there, dana, [])
  await expectRefusal(await move(hers, 'assets', `${folder}/a.txt`, there, 'a.txt'), 404, 'Folder not found')
  await allow(request, there, dana, everything)
  await allow(request, folder, dana, ['view'])
  expect((await move(hers, 'assets', `${folder}/a.txt`, there, 'a.txt')).status()).toBe(403)

  // This one has a setting of its own, which goes with it.
  expect(await (await move(hers, 'assets', `${folder}/b.txt`, there, 'b.txt')).json()).toMatchObject({ may: ['view', 'edit'] })
})

test('a folder is only moved or deleted by someone who may change everything in it', async ({ request }) => {
  const inner = `${folder}/outer/inner`
  await createFolder(request, folder, 'outer')
  await createFolder(request, `${folder}/outer`, 'inner')
  await uploaded(request, inner, 'a.txt')
  await allow(request, `${inner}/a.txt`, dana, ['view'])
  const detail = `You may not change everything in "${folder}/outer"`
  await expectRefusal(await move(hers, 'folders', `${folder}/outer`, folder, 'x'), 403, detail)
  await expectRefusal(await removeFolder(hers, `${folder}/outer`), 403, detail)

  // Also not what is hidden from them, which is not named.
  await allow(request, `${inner}/a.txt`, dana, [])
  await expectRefusal(await removeFolder(hers, `${folder}/outer`), 403, detail)
  await allow(request, `${inner}/a.txt`, dana, ['view', 'edit'])
  expect((await removeFolder(hers, `${folder}/outer`)).status()).toBe(200)
})

test('an owner sees and changes the settings, and others cannot', async ({ request }) => {
  await uploaded(request, folder, 'a.txt')
  const path = `${folder}/a.txt`
  const of = async (where: string) =>
    (await (await permissions(request, where)).json()).find((each: { account: Account }) => each.account.id === dana.id)
  expect(await of(path)).toEqual({ account: dana, may: everything, from: null })

  await allow(request, folder, dana, ['view', 'edit'])

  expect(await of(folder)).toEqual({ account: dana, may: ['view', 'edit'], from: folder })
  expect(await of(path)).toEqual({ account: dana, may: ['view', 'edit'], from: folder })
  await allow(request, path, dana, [])
  expect(await of(path)).toEqual({ account: dana, may: [], from: path })
  const everyone = await (await permissions(request, path)).json()
  expect(everyone.some((each: { account: Account }) => each.account.name === owner.name)).toBe(false)

  const params = { path, account: dana.id }
  expect((await request.delete('/api/permissions', { params })).status()).toBe(204)
  expect(await of(path)).toEqual({ account: dana, may: ['view', 'edit'], from: folder })

  await expectRefusal(await permissions(hers, folder), 403, 'Only an owner can do this')
  await expectRefusal(await hers.put('/api/permissions', { params, data: { may: everything } }), 403, 'Only an owner can do this')
  await expectRefusal(await hers.delete('/api/permissions', { params }), 403, 'Only an owner can do this')
})

test('refuses settings that make no sense', async ({ request }) => {
  const set = (account: string, may: unknown, path = folder) =>
    request.put('/api/permissions', { params: { path, account }, data: { may } })
  await expectRefusal(await set(dana.id, ['edit']), 400, 'Everything else is only possible together with view')
  await expectRefusal(await set(dana.id, undefined), 400, 'Say what they may do. An empty list is nothing')
  expect((await set(dana.id, ['fly'])).status()).toBe(400)
  await expectRefusal(await set('missing', ['view']), 404, 'Account not found')
  await expectRefusal(await set(dana.id, ['view'], `/${unique('missing')}`), 404, 'File or folder not found')
  const other = await newAccount(request, 'second', 'user')
  await request.put(`/api/accounts/${other.id}/role`, { data: { role: 'owner' } })
  await expectRefusal(await set(other.id, ['view']), 400, 'An owner may always do everything')
  await request.delete(`/api/accounts/${other.id}`)
})

test('a setting works on something protected, which itself stays as it is', async ({ request }) => {
  await uploaded(request, folder, 'a.txt')
  await protectedNow(request, 'folder', folder)
  const [before] = (await listed(request, folder)).items
  await allow(request, `${folder}/a.txt`, dana, ['view'])
  expect((await listed(request, folder)).items).toEqual([before])
})
