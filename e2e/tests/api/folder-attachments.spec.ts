import { expect, test, type APIRequestContext } from '@playwright/test'
import {
  attached,
  attachToFolder,
  createFolder,
  expectRefusal,
  listed,
  newFolder,
  readFolderAttachment,
  uploaded,
  word,
} from './client.ts'

// What happens to them in the trash is in trash.spec.ts.

let folder: string

test.beforeEach(async ({ request }) => {
  folder = await newFolder(request)
})

const remove = (request: APIRequestContext, path: string, name: string) =>
  request.delete('/api/folders/attachments', { params: { path, name } })

test('attaches text to a folder, lists it, changes it and deletes it', async ({ request }) => {
  const list = async () =>
    (await request.get('/api/folders/attachments', { params: { path: folder } })).json()
  expect(await list()).toEqual([])

  const saved = await attachToFolder(request, folder, 'rules.md', 'one')

  expect(saved.status()).toBe(200)
  expect(await saved.json()).toEqual([{ name: 'rules.md', type: 'text/markdown', size: 3 }])
  expect((await attachToFolder(request, folder, 'rules.md', 'second')).status()).toBe(200)
  expect(await list()).toEqual([{ name: 'rules.md', type: 'text/markdown', size: 6 }])
  const content = await readFolderAttachment(request, folder, 'rules.md')
  expect(await content.text()).toBe('second')
  expect(content.headers()['x-content-type-options']).toBe('nosniff')

  expect((await remove(request, folder, 'rules.md')).status()).toBe(204)
  expect(await list()).toEqual([])
  await expectRefusal(await readFolderAttachment(request, folder, 'rules.md'), 404, 'Attachment not found')
})

test('has the same limits as for a file', async ({ request }) => {
  expect((await attachToFolder(request, folder, 'a.json', '{')).status()).toBe(400)
  expect((await attachToFolder(request, folder, 'a/b', 'x')).status()).toBe(400)
  expect((await attachToFolder(request, folder, 'a.txt', 'x'.repeat(256 * 1024 + 1))).status()).toBe(413)
})

test('attaches only to folders', async ({ request }) => {
  await uploaded(request, folder, 'a.txt')
  for (const path of [`${folder}/a.txt`, `${folder}/missing`]) {
    expect((await attachToFolder(request, path, 'a.md', 'x')).status()).toBe(404)
  }
})

test('does not list attachments as files or folders', async ({ request }) => {
  await attachToFolder(request, folder, 'rules.md', 'x')

  expect((await listed(request, folder, { recursive: true })).total).toBe(0)
  expect(await (await request.get('/api/folders', { params: { parent: folder } })).json()).toEqual([])
})

test('does not count a folder with an attachment as empty', async ({ request }) => {
  await attachToFolder(request, folder, 'rules.md', 'x')
  const drop = () => request.delete('/api/folders', { params: { path: folder } })

  await expectRefusal(await drop(), 409, 'The folder is not empty')

  await remove(request, folder, 'rules.md')
  expect((await drop()).status()).toBe(204)
})

test('finds folders by their attachments, but not the files in them', async ({ request }) => {
  const id = word()
  await createFolder(request, folder, 'b')
  await createFolder(request, folder, 'A')
  await uploaded(request, `${folder}/b`, 'inside.txt')
  await uploaded(request, folder, 'own.txt')
  await attached(request, `${folder}/own.txt`, 'own.md', id)
  await attachToFolder(request, `${folder}/b`, 'rules.md', `${id} spelling`)
  await attachToFolder(request, `${folder}/A`, 'rules.md', `${id} ${'other words '.repeat(50)}`)

  const response = await request.get('/api/assets/search', { params: { q: id } })

  const page = await response.json()
  // The best match comes first, as it does for files.
  expect(page.folders).toEqual([
    { name: 'b', path: `${folder}/b`, foundIn: ['rules.md'] },
    { name: 'A', path: `${folder}/A`, foundIn: ['rules.md'] },
  ])
  expect(page.total).toBe(1)
  expect(page.items.map((item: { name: string }) => item.name)).toEqual(['own.txt'])
})

test('gives everything that counts for a file, the closest last', async ({ request }) => {
  await createFolder(request, folder, 'inner')
  await createFolder(request, folder, 'other')
  const path = `${folder}/inner/a.docx`
  await uploaded(request, `${folder}/inner`, 'a.docx')
  const top = `${word()}.md`
  await attachToFolder(request, '/', top, 'for everything')
  await attachToFolder(request, folder, 'rules.md', 'outer')
  await attachToFolder(request, folder, 'b.json', '{}')
  await attachToFolder(request, `${folder}/other`, 'no.md', 'not for this file')
  await attachToFolder(request, `${folder}/inner`, 'rules.md', 'inner')
  await attached(request, path, 'rules.md', 'own')
  const applying = async (params: object = {}) => {
    const response = await request.get('/api/assets/attachments/applying', { params: { path, ...params } })
    expect(response.status()).toBe(200)
    return response.json()
  }

  const found = await applying()

  // Other tests may attach something at the top too.
  const expected = [
    { from: '/', kind: 'folder', name: top, type: 'text/markdown', size: 14 },
    { from: folder, kind: 'folder', name: 'b.json', type: 'application/json', size: 2 },
    { from: folder, kind: 'folder', name: 'rules.md', type: 'text/markdown', size: 5 },
    { from: `${folder}/inner`, kind: 'folder', name: 'rules.md', type: 'text/markdown', size: 5 },
    { from: path, kind: 'file', name: 'rules.md', type: 'text/markdown', size: 3 },
  ]
  expect(found.filter(({ from, name }: { from: string; name: string }) => from !== '/' || name === top)).toEqual(expected)
  const texts = (await applying({ text: true })).slice(-4).map(({ text }: { text: string }) => text)
  expect(texts).toEqual(['{}', 'outer', 'inner', 'own'])

  await remove(request, '/', top)
})

test('gives what counts only for a file that is there', async ({ request }) => {
  const response = await request.get('/api/assets/attachments/applying', { params: { path: `${folder}/no.txt` } })
  await expectRefusal(response, 404, 'File not found')
})
