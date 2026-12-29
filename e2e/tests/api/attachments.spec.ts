import { expect, test, type APIRequestContext } from '@playwright/test'
import {
  attach,
  attached,
  createFolder,
  expectRefusal,
  listed,
  newFolder,
  unique,
  uploaded,
  type AssetPage,
} from './client.ts'

let folder: string
let path: string

test.beforeEach(async ({ request }) => {
  folder = await newFolder(request)
  path = `${folder}/a.docx`
  await uploaded(request, folder, 'a.docx')
})

const read = (request: APIRequestContext, of: string, name: string) =>
  request.get('/api/assets/attachments/content', { params: { path: of, name } })

const names = async (request: APIRequestContext, of: string) => {
  const response = await request.get('/api/assets/attachments', { params: { path: of } })
  expect(response.status()).toBe(200)
  return (await response.json()).map((attachment: { name: string }) => attachment.name)
}

test('attaches text to a file and gives it back exactly', async ({ request }) => {
  const rules = '# Rules\r\n\r\n- Keep the “tone” friendly ✓\n\tand short  \n'

  const response = await attach(request, path, 'agent-rules.md', rules)

  expect(response.status()).toBe(200)
  const attachments = [{ name: 'agent-rules.md', type: 'text/markdown', size: Buffer.byteLength(rules) }]
  expect(await response.json()).toMatchObject({ path, attachments })
  expect((await listed(request, folder)).items[0].attachments).toEqual(attachments)
  const content = await read(request, path, 'agent-rules.md')
  expect(await content.text()).toBe(rules)
  expect(content.headers()['content-type'].toLowerCase()).toBe('text/markdown;charset=utf-8')
  expect(content.headers()['x-content-type-options']).toBe('nosniff')
})

test('lists attachments by name, with the type that the name gives', async ({ request }) => {
  for (const name of ['c.JSON', 'b.yml', 'notes', 'page.html', 'A.md']) await attached(request, path, name, '{}')

  const response = await request.get('/api/assets/attachments', { params: { path } })

  const types = (await response.json()).map(({ name, type }: { name: string; type: string }) => [name, type])
  expect(types).toEqual([
    ['A.md', 'text/markdown'],
    ['b.yml', 'application/yaml'],
    ['c.JSON', 'application/json'],
    ['notes', 'text/plain'],
    // Never sent as a page, which could carry scripts.
    ['page.html', 'text/plain'],
  ])
})

test('replaces the text, unless asked only to create', async ({ request }) => {
  await attached(request, path, 'a.md', 'one')
  await attached(request, path, 'a.md', 'two')

  const refused = await attach(request, path, 'a.md', 'three', { 'If-None-Match': '*' })

  await expectRefusal(refused, 409, 'An attachment with that name already exists')
  expect(await (await read(request, path, 'a.md')).text()).toBe('two')
  expect(await names(request, path)).toEqual(['a.md'])
})

test('deletes an attachment', async ({ request }) => {
  await attached(request, path, 'a.md', 'one')
  await attached(request, path, 'b.md', 'two')
  const remove = () => request.delete('/api/assets/attachments', { params: { path, name: 'a.md' } })

  expect((await remove()).status()).toBe(204)

  expect(await names(request, path)).toEqual(['b.md'])
  await expectRefusal(await read(request, path, 'a.md'), 404, 'Attachment not found')
  await expectRefusal(await remove(), 404, 'Attachment not found')
})

for (const text of ['{"a": }', '', '{} {}']) {
  test(`rejects "${text}" as JSON and keeps what was there`, async ({ request }) => {
    await attached(request, path, 'data.json', '{"a": 1}')

    const response = await attach(request, path, 'data.json', text)

    expect(response.status()).toBe(400)
    expect((await response.json()).detail).toContain('is not valid JSON')
    expect(await (await read(request, path, 'data.json')).text()).toBe('{"a": 1}')
  })
}

test('rejects bytes that are not text', async ({ request }) => {
  await expectRefusal(
    await attach(request, path, 'a.md', Buffer.from([0x89, 0x50, 0xff])),
    400,
    'An attachment must be text in UTF-8',
  )
})

test('allows 256 KB for each attachment, and 20 for each file', async ({ request }) => {
  await attached(request, path, '0.txt', 'x'.repeat(256 * 1024))
  await expectRefusal(
    await attach(request, path, 'big.txt', 'x'.repeat(256 * 1024 + 1)),
    413,
    'An attachment can be at most 256 KB',
  )
  for (let number = 1; number < 20; number++) await attached(request, path, `${number}.txt`, 'x')

  await expectRefusal(await attach(request, path, '20.txt', 'x'), 400, 'A file can have at most 20 attachments')
  // One that is there can still be changed.
  await attached(request, path, '19.txt', 'y')
})

for (const name of ['', ' a', 'a/b', '..', 'a:b']) {
  test(`rejects the attachment name "${name}"`, async ({ request }) => {
    const response = await attach(request, path, name, 'x')
    expect(response.status()).toBe(400)
    expect((await response.json()).detail).toContain('An attachment name cannot be blank')
  })
}

test('attaches only to files', async ({ request }) => {
  expect((await attach(request, folder, 'a.md', 'x')).status()).toBe(404)
  expect((await attach(request, `${path}x`, 'a.md', 'x')).status()).toBe(404)
})

test('keeps attachments through a rename, a move, the trash and a restore', async ({ request }) => {
  await attached(request, path, 'a.md', 'kept')
  await createFolder(request, folder, 'inner')
  const moved = await request.post('/api/assets/move', {
    params: { path },
    data: { folder: `${folder}/inner`, name: 'b.docx' },
  })
  expect(moved.status()).toBe(200)
  const now = `${folder}/inner/b.docx`
  expect(await (await read(request, now, 'a.md')).text()).toBe('kept')

  expect((await request.delete('/api/assets', { params: { path: now } })).status()).toBe(204)
  const trash: { id: string; path: string }[] = await (await request.get('/api/trash')).json()
  const { id } = trash.find((item) => item.path === now)!
  expect((await request.post(`/api/trash/${id}/restore`)).status()).toBe(200)

  expect(await (await read(request, now, 'a.md')).text()).toBe('kept')
})

test('does not list attachments as files', async ({ request }) => {
  await attached(request, path, 'a.md', 'x')

  expect((await listed(request, folder, { recursive: true })).total).toBe(1)
})

/** A word that no other test has. Hyphens would make it several. */
const word = () => unique('w').replaceAll('-', '')

async function found(request: APIRequestContext, q: string): Promise<AssetPage> {
  const response = await request.get('/api/assets/search', { params: { q } })
  expect(response.status()).toBe(200)
  return response.json()
}

const results = async (request: APIRequestContext, q: string) =>
  (await found(request, q)).items.map(({ name, foundIn }) => [name, foundIn])

test('finds a file by the text or the name of its attachments, as soon as they are saved', async ({ request }) => {
  const [inText, inName] = [word(), word()]
  await attached(request, path, 'rules.md', `Write in a friendly ${inText} style.`)
  await attached(request, path, `${inName}-notes.txt`, 'x')

  expect(await results(request, inText.toUpperCase())).toEqual([['a.docx', ['rules.md']]])
  expect(await results(request, inName)).toEqual([['a.docx', [`${inName}-notes.txt`]]])
})

test('finds every word in any order, whole or from its start, in one attachment', async ({ request }) => {
  const id = word()
  await attached(request, path, 'one.md', `${id} rules for editing the brand's "tone"`)
  await attached(request, path, 'two.md', `${id} pictures`)

  const matches = [['a.docx', ['one.md']]]
  expect(await results(request, `editing rules ${id}`)).toEqual(matches)
  expect(await results(request, `${id} edit`)).toEqual(matches)
  expect(await results(request, `${id} brand's`)).toEqual(matches)
  expect(await results(request, `"${id}" (tone)`)).toEqual(matches)
  expect(await results(request, `${id} rules pictures`)).toEqual([])
  expect(await results(request, `${id} diting`)).toEqual([])
})

test('reads special characters in a search as ordinary text', async ({ request }) => {
  const id = word()
  await attached(request, path, 'one.md', `${id} alpha or beta`)

  // Each of these would mean something to the index.
  for (const q of [`${id} -alpha`, `${id} OR beta`, `${id}*`, `${id} alpha?`, `${id} "alpha`, `${id} \\`, `~[${id}] {beta`]) {
    expect(await results(request, q), q).toHaveLength(1)
  }
  expect((await found(request, '***')).total).toBe(0)
})

test('lists each file once, those found by name first, then the best matches', async ({ request }) => {
  const id = word()
  await uploaded(request, folder, `z-${id}.txt`)
  await attached(request, `${folder}/z-${id}.txt`, 'also.md', id)
  await uploaded(request, folder, 'many.txt')
  await attached(request, `${folder}/many.txt`, '1.md', `${id} ${id} ${id}`)
  await attached(request, `${folder}/many.txt`, '2.md', `${id} ${id}`)
  await attached(request, path, '1.md', `${id} ${'other words '.repeat(50)}`)

  expect(await results(request, id)).toEqual([
    [`z-${id}.txt`, ['also.md']],
    ['many.txt', ['1.md', '2.md']],
    ['a.docx', ['1.md']],
  ])
})

test('finds a word at the end of a long attachment', async ({ request }) => {
  const id = word()
  await attached(request, path, 'long.md', `${'words '.repeat(40_000)}${id}`)

  expect(await results(request, id)).toEqual([['a.docx', ['long.md']]])
})

test('no longer finds text that was changed, deleted or put in the trash', async ({ request }) => {
  const [before, after] = [word(), word()]
  await attached(request, path, 'a.md', before)
  await attached(request, path, 'a.md', after)
  expect(await results(request, before)).toEqual([])
  expect(await results(request, after)).toHaveLength(1)

  await request.post('/api/assets/move', { params: { path }, data: { folder, name: 'b.docx' } })
  expect(await results(request, after)).toEqual([['b.docx', ['a.md']]])

  await request.delete('/api/assets', { params: { path: `${folder}/b.docx` } })
  expect(await results(request, after)).toEqual([])
  const trash: { id: string; path: string }[] = await (await request.get('/api/trash')).json()
  await request.post(`/api/trash/${trash.find((item) => item.path === `${folder}/b.docx`)!.id}/restore`)
  expect(await results(request, after)).toHaveLength(1)

  await request.delete('/api/assets/attachments', { params: { path: `${folder}/b.docx`, name: 'a.md' } })
  expect(await results(request, after)).toEqual([])
})

test('finds the file that an attachment belongs to by the name of the attachment', async ({ request }) => {
  await uploaded(request, folder, 'Shoe.jpg')
  await attached(request, `${folder}/Shoe.jpg`, 'README2.md', 'x')
  const inFolder = async (q: string) =>
    (await found(request, q)).items.filter((item) => item.path.startsWith(`${folder}/`)).map(({ name, foundIn }) => [name, foundIn])

  for (const q of ['readme2', 'README2.md', 'readme', 'read', 'readme2.m']) {
    expect.soft(await inFolder(q), q).toEqual([['Shoe.jpg', ['README2.md']]])
  }
  // Only from the start of a word.
  expect.soft(await inFolder('adme2')).toEqual([])
})
