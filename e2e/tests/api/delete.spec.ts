import { expect, test, type APIRequestContext } from '../test.ts'
import { createFolder, expectRefusal, list, listed, newFolder, uploadImage } from './client.ts'

const deleteFile = (request: APIRequestContext, path: string) =>
  request.delete('/api/assets', { params: { path } })

const deleteFolder = (request: APIRequestContext, path: string, recursive?: boolean) =>
  request.delete('/api/folders', { params: { path, ...(recursive !== undefined && { recursive }) } })

const thumbnail = async (request: APIRequestContext, path: string) =>
  (await request.get('/api/assets/thumbnail', { params: { path } })).status()

// What happens to deleted items is in trash.spec.ts. That a stored thumbnail goes once its file is deleted
// for good cannot be seen here. The backend's ThumbnailCleanupTest checks it.
test('deletes a file, which takes its thumbnail with it', async ({ request }) => {
  const folder = await newFolder(request)
  await uploadImage(request, folder, 'a.png')

  const response = await deleteFile(request, `${folder}/a.png`)
  expect(response.status()).toBe(200)
  // What it is called in the trash, to put it back with.
  const { id } = await response.json()
  expect((await (await request.get('/api/trash')).json()).find((item: { id: string }) => item.id === id).path).toBe(`${folder}/a.png`)

  expect((await listed(request, folder)).total).toBe(0)
  expect(await thumbnail(request, `${folder}/a.png`)).toBe(404)
  // The name is free to use again.
  await uploadImage(request, folder, 'a.png')
})

test('deletes an empty folder', async ({ request }) => {
  const folder = await newFolder(request)

  expect((await deleteFolder(request, folder)).status()).toBe(200)

  expect((await list(request, folder)).status()).toBe(404)
})

test('deletes a folder with contents only when asked to', async ({ request }) => {
  const folder = await newFolder(request)
  await createFolder(request, folder, 'inner')
  await uploadImage(request, `${folder}/inner`, 'a.png')

  await expectRefusal(await deleteFolder(request, folder), 409, 'The folder is not empty')
  expect(await thumbnail(request, `${folder}/inner/a.png`)).toBe(200)

  expect((await deleteFolder(request, folder, true)).status()).toBe(200)
  expect((await deleteFolder(request, folder)).status()).toBe(404)
  expect(await thumbnail(request, `${folder}/inner/a.png`)).toBe(404)
})

for (const path of ['/', '', 'relative', '/..', '/a/../..']) {
  test(`refuses to delete the path "${path}"`, async ({ request }) => {
    expect((await deleteFolder(request, path, true)).status()).toBe(400)
    expect((await deleteFile(request, path)).status()).toBe(400)
  })
}

test('does not delete one kind as the other', async ({ request }) => {
  const folder = await newFolder(request)
  await uploadImage(request, folder, 'a.png')

  expect((await deleteFile(request, folder)).status()).toBe(404)
  expect((await deleteFolder(request, `${folder}/a.png`)).status()).toBe(404)
})
