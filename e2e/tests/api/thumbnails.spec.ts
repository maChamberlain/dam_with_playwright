import { expect, test, type APIRequestContext } from '@playwright/test'
import { expectThumbnailStatus, newFolder, png, text, uploaded } from './client.ts'

const thumbnail = (request: APIRequestContext, path: string) =>
  request.get('/api/assets/thumbnail', { params: { path } })

test('makes a smaller copy of an uploaded PNG, and says when it is ready', async ({ request }) => {
  const folder = await newFolder(request)
  const path = `${folder}/a.png`

  expect((await uploaded(request, folder, 'a.png', png(800, 400), 'image/png')).thumbnail).toBe('pending')
  await expectThumbnailStatus(request, path, 'ready')

  const response = await thumbnail(request, path)
  expect(response.status()).toBe(200)
  expect(response.headers()['content-type']).toBe('image/png')
  const copy = await response.body()
  // The width and height in the header of a PNG.
  expect([copy.readUInt32BE(16), copy.readUInt32BE(20)]).toEqual([200, 100])
})

test('makes no thumbnail for other files', async ({ request }) => {
  const folder = await newFolder(request)

  expect((await uploaded(request, folder, 'a.png', text, 'text/plain')).thumbnail).toBe('none')

  await expectThumbnailStatus(request, `${folder}/a.png`, 'none')
  expect((await thumbnail(request, `${folder}/a.png`)).status()).toBe(404)
})

test('marks a file that is not really an image as failed', async ({ request }) => {
  const folder = await newFolder(request)

  await uploaded(request, folder, 'a.png', Buffer.from('not a png'), 'image/png')

  await expectThumbnailStatus(request, `${folder}/a.png`, 'failed')
  expect((await thumbnail(request, `${folder}/a.png`)).status()).toBe(404)
})

test('does not decode an image with too many pixels', async ({ request }) => {
  const folder = await newFolder(request)
  // A tiny file that claims to be 100,000 pixels square would need 40 GB to decode.
  const data = png(100_000, 100_000, { width: 1, height: 1 })

  await uploaded(request, folder, 'a.png', data, 'image/png')

  await expectThumbnailStatus(request, `${folder}/a.png`, 'failed')
})

for (const [path, status] of [
  ['missing.png', 400],
  ['/missing.png', 404],
  ['/a/../../b.png', 400],
  ['/', 400],
] as const) {
  test(`answers ${status} for the thumbnail of "${path}"`, async ({ request }) => {
    expect((await thumbnail(request, path)).status()).toBe(status)
  })
}
