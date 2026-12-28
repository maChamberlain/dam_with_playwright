import { expect, test, type APIRequestContext } from '@playwright/test'
import { newFolder, png, unique, uploaded } from './client.ts'

const html = Buffer.from('<script>alert(1)</script>')

// One pixel each.
const images = {
  'image/png': png(1, 1),
  'image/gif': Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64'),
  'image/bmp': Buffer.from('424d3a0000000000000036000000280000000100000001000000010018' + '00'.repeat(29), 'hex'),
  'image/jpeg': Buffer.from(
    '/9j/4AAQSkZJRgABAgAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/9oACAEBAAA/APn+v//Z',
    'base64',
  ),
}

const fetchContent = (request: APIRequestContext, path: string, view?: boolean) =>
  request.get('/api/assets/content', { params: { path, ...(view !== undefined && { view }) } })

test('downloads the bytes under the name of the file', async ({ request }) => {
  const folder = await newFolder(request)
  const id = unique('x')
  const name = `réport ${id}.txt`
  await uploaded(request, folder, name, html)

  const response = await fetchContent(request, `${folder}/${name}`)

  expect(response.status()).toBe(200)
  expect(await response.body()).toEqual(html)
  const headers = response.headers()
  expect(headers['content-type']).toBe('application/octet-stream')
  expect(headers['content-length']).toBe(String(html.length))
  expect(headers['x-content-type-options']).toBe('nosniff')
  expect(headers['content-disposition']).toMatch(/^attachment;/)
  expect(headers['content-disposition'].endsWith(`filename*=UTF-8''r%C3%A9port%20${id}.txt`)).toBe(true)
})

for (const [type, data] of Object.entries(images)) {
  test(`shows a real ${type} in the browser with its true type`, async ({ request }) => {
    const folder = await newFolder(request)
    await uploaded(request, folder, 'file', data, 'text/html')

    const response = await fetchContent(request, `${folder}/file`, true)

    expect(response.status()).toBe(200)
    expect(await response.body()).toEqual(data)
    expect(response.headers()['content-type']).toBe(type)
    expect(response.headers()['content-disposition']).toMatch(/^inline/)
  })
}

for (const claimed of ['text/html', 'image/png', 'image/svg+xml']) {
  test(`never shows a page in the browser when it claims to be ${claimed}`, async ({ request }) => {
    const folder = await newFolder(request)
    await uploaded(request, folder, 'file', html, claimed)

    const response = await fetchContent(request, `${folder}/file`, true)

    expect(response.status()).toBe(200)
    expect(response.headers()['content-type']).toBe('application/octet-stream')
    expect(response.headers()['content-disposition']).toMatch(/^attachment/)
  })
}

for (const [path, status] of [
  ['/missing.txt', 404],
  ['relative', 400],
  ['/a/../../b', 400],
  ['/', 400],
] as const) {
  test(`answers ${status} for the content of "${path}"`, async ({ request }) => {
    expect((await fetchContent(request, path)).status()).toBe(status)
  })
}
