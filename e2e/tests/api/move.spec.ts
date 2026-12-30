import { expect, test, type APIRequestContext } from '../test.ts'
import {
  createFolder,
  expectRefusal,
  list,
  listed,
  newFolder,
  saveMetadata,
  uploaded,
  uploadImage,
  everything,
} from './client.ts'

let top: string

test.beforeEach(async ({ request }) => {
  top = await newFolder(request)
  await createFolder(request, top, 'inner')
})

function move(request: APIRequestContext, kind: 'assets' | 'folders', path: string, folder: string, name: string) {
  return request.post(`/api/${kind}/move`, { params: { path }, data: { folder, name } })
}

async function expectThumbnail(request: APIRequestContext, path: string) {
  expect((await request.get('/api/assets/thumbnail', { params: { path } })).status()).toBe(200)
}

test('renames and moves a file, keeping its details and thumbnail', async ({ request }) => {
  await uploadImage(request, top, 'a.png')
  const details = JSON.stringify({ title: 'Team', description: '', tags: ['brand'] })
  expect((await saveMetadata(request, `${top}/a.png`, details)).status()).toBe(200)

  const moved = await move(request, 'assets', `${top}/a.png`, `${top}/inner`, 'b.png')

  expect(moved.status()).toBe(200)
  expect(await moved.json()).toMatchObject({
    path: `${top}/inner/b.png`,
    name: 'b.png',
    title: 'Team',
    tags: ['brand'],
    thumbnail: 'ready',
  })
  await expectThumbnail(request, `${top}/inner/b.png`)
  expect((await listed(request, top)).total).toBe(0)
  expect((await listed(request, `${top}/inner`)).items[0].name).toBe('b.png')
})

test('never overwrites, and numbers a file whose new name is taken', async ({ request }) => {
  await uploaded(request, top, 'a.txt')
  await uploaded(request, top, 'b.txt')

  const ontoFile = await move(request, 'assets', `${top}/a.txt`, top, 'b.txt')
  expect((await ontoFile.json()).path).toBe(`${top}/b(1).txt`)
  // It already has the first free number.
  const again = await move(request, 'assets', `${top}/b(1).txt`, top, 'b.txt')
  expect((await again.json()).path).toBe(`${top}/b(1).txt`)
  const ontoFolder = await move(request, 'assets', `${top}/b(1).txt`, top, 'inner')
  expect((await ontoFolder.json()).path).toBe(`${top}/inner(1)`)
  // Folders are not numbered.
  const folderOntoFile = await move(request, 'folders', `${top}/inner`, top, 'b.txt')
  await expectRefusal(folderOntoFile, 409, 'A file with that name already exists')

  expect((await listed(request, top)).total).toBe(2)
})

test('leaves a file that stays where it is', async ({ request }) => {
  await uploaded(request, top, 'a.txt')

  const response = await move(request, 'assets', `${top}/a.txt`, top, 'a.txt')

  expect(response.status()).toBe(200)
  expect((await response.json()).path).toBe(`${top}/a.txt`)
})

for (const name of ['', ' b.png', '..', 'b/c', 'b:c']) {
  test(`refuses to rename a file to "${name}"`, async ({ request }) => {
    await uploaded(request, top, 'a.txt')

    expect((await move(request, 'assets', `${top}/a.txt`, top, name)).status()).toBe(400)
  })
}

test('refuses a missing file or destination', async ({ request }) => {
  await uploaded(request, top, 'a.txt')
  const file = `${top}/a.txt`

  await expectRefusal(await move(request, 'assets', `${top}/no.txt`, top, 'b.txt'), 404, 'File not found')
  await expectRefusal(await move(request, 'assets', file, `${top}/nowhere`, 'a.txt'), 404, 'Folder not found')
  expect((await move(request, 'assets', file, `${top}/..`, 'a.txt')).status()).toBe(400)
  expect((await request.post('/api/assets/move', { params: { path: file }, data: {} })).status()).toBe(400)
})

test('renames and moves a folder with its contents', async ({ request }) => {
  await createFolder(request, top, 'other')
  await uploadImage(request, `${top}/inner`, 'a.png')

  const moved = await move(request, 'folders', `${top}/inner`, `${top}/other`, 'renamed')

  expect(moved.status()).toBe(200)
  expect(await moved.json()).toEqual({ name: 'renamed', path: `${top}/other/renamed`, protectedBy: null, may: everything, hasFolders: false })
  await expectThumbnail(request, `${top}/other/renamed/a.png`)
  expect((await list(request, `${top}/inner`)).status()).toBe(404)
})

test('does not move a folder into itself', async ({ request }) => {
  await createFolder(request, `${top}/inner`, 'deeper')

  for (const target of [top, `${top}/inner`, `${top}/inner/deeper`]) {
    await expectRefusal(await move(request, 'folders', top, target, 'x'), 400, 'A folder cannot be moved into itself')
  }
  // A name that only starts the same way is a different folder.
  await createFolder(request, top, 'inner2')
  expect((await move(request, 'folders', `${top}/inner`, `${top}/inner2`, 'inner')).status()).toBe(200)
})

test('keeps the top folder put', async ({ request }) => {
  await expectRefusal(await move(request, 'folders', '/', top, 'x'), 400, 'The top folder cannot be moved')
})
