import { expect, test } from '../test.ts'
import { attachToFolder, createFolder, expectRefusal, newFolder, unique, uploaded, everything } from './client.ts'

test('creates a folder and lists it', async ({ request }) => {
  const name = unique('folder')

  const created = await createFolder(request, '/', name)
  expect(created.status()).toBe(201)
  expect(await created.json()).toEqual({ name, path: `/${name}`, protectedBy: null, may: everything, hasFolders: false })
  const child = await createFolder(request, `/${name}`, 'child')
  expect(child.status()).toBe(201)
  expect((await child.json()).path).toBe(`/${name}/child`)

  const top = await request.get('/api/folders', { params: { parent: '/' } })
  expect(top.status()).toBe(200)
  expect(await top.json()).toContainEqual({ name, path: `/${name}`, protectedBy: null, may: everything, hasFolders: true })
  const inside = await request.get('/api/folders', { params: { parent: `/${name}` } })
  expect(await inside.json()).toEqual([
    { name: 'child', path: `/${name}/child`, protectedBy: null, may: everything, hasFolders: false },
  ])
})

test('says that a folder has folders in it, but not for files', async ({ request }) => {
  const folder = await newFolder(request)
  await createFolder(request, folder, 'child')
  await uploaded(request, `${folder}/child`, 'notes.txt')
  await attachToFolder(request, `${folder}/child`, 'rules.md', 'x')

  const [child] = await (await request.get('/api/folders', { params: { parent: folder } })).json()

  expect(child.hasFolders).toBe(false)
})

test('rejects a duplicate name', async ({ request }) => {
  const folder = await newFolder(request)

  const second = await createFolder(request, '/', folder.slice(1))

  await expectRefusal(second, 409, 'A folder with that name already exists')
})

test('reports a missing parent', async ({ request }) => {
  const parent = `/${unique('missing')}`

  expect((await createFolder(request, parent, 'child')).status()).toBe(404)
  await expectRefusal(await request.get('/api/folders', { params: { parent } }), 404, 'Folder not found')
})

for (const name of ['', '   ', '.', '..', 'a/b', 'a:b', 'a[1]', 'a|b', 'a*b', ' padded ']) {
  test(`rejects the folder name "${name}"`, async ({ request }) => {
    expect((await createFolder(request, '/', name)).status()).toBe(400)
  })
}

for (const parent of ['', 'relative', '/..', '/../..', '/a//b', '/a/']) {
  test(`rejects the parent path "${parent}"`, async ({ request }) => {
    expect((await createFolder(request, parent, unique('folder'))).status()).toBe(400)
    expect((await request.get('/api/folders', { params: { parent } })).status()).toBe(400)
  })
}

test('rejects missing fields', async ({ request }) => {
  expect((await request.post('/api/folders', { data: {} })).status()).toBe(400)
})

test('creates only one folder when requests race', async ({ request }) => {
  const parent = await newFolder(request)
  for (let round = 0; round < 20; round++) {
    const responses = await Promise.all(
      Array.from({ length: 8 }, () => createFolder(request, parent, `contested-${round}`)),
    )

    const statuses = responses.map((response) => response.status()).sort()
    expect(statuses).toEqual([201, 409, 409, 409, 409, 409, 409, 409])
  }
})
