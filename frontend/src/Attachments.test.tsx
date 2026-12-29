import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'
import { afterAll, afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest'
import FolderBrowser from './FolderBrowser.tsx'
import { openReplace, openSettings, openTab } from './test-steps.ts'

const PATH = '/brochure.docx'
let texts: Record<string, string>
let folderTexts: Record<string, Record<string, string>>
let version: number
let asked: string[]

const listOf = (from: Record<string, string>) =>
  Object.entries(from).map(([name, text]) => ({ name, type: 'text/plain', size: text.length }))

const asset = (foundIn: string[] = []) => ({
  name: 'brochure.docx',
  path: PATH,
  mimeType: 'image/png',
  size: 2048,
  thumbnail: 'ready',
  title: '',
  description: '',
  tags: [],
  modified: `2026-12-28T10:00:0${version}Z`,
  attachments: listOf(texts),
  foundIn,
})
const pathIn = (request: Request) => new URL(request.url).searchParams.get('path')!
const nameIn = (request: Request) => new URL(request.url).searchParams.get('name')!
const page = (...items: object[]) => HttpResponse.json({ items, total: items.length, offset: 0, limit: 20 })

const server = setupServer(
  http.get('*/api/folders/protection', () => HttpResponse.json({ protectedBy: null })),
  http.get('*/api/folders/attachments', ({ request }) => HttpResponse.json(listOf(folderTexts[pathIn(request)] ?? {}))),
  http.get('*/api/folders/attachments/content', ({ request }) =>
    HttpResponse.text(folderTexts[pathIn(request)][nameIn(request)]),
  ),
  http.put('*/api/folders/attachments', async ({ request }) => {
    const path = pathIn(request)
    folderTexts[path] = { ...folderTexts[path], [nameIn(request)]: await request.text() }
    return HttpResponse.json(listOf(folderTexts[path]))
  }),
  http.delete('*/api/folders/attachments', ({ request }) => {
    delete folderTexts[pathIn(request)][nameIn(request)]
    return new HttpResponse(null, { status: 204 })
  }),
  http.get('*/api/assets/attachments/applying', () =>
    HttpResponse.json([
      ...['/', '/Marketing'].flatMap((from) =>
        listOf(folderTexts[from] ?? {}).map((attachment) => ({ ...attachment, from, kind: 'folder' })),
      ),
      ...listOf(texts).map((attachment) => ({ ...attachment, from: PATH, kind: 'file' })),
    ]),
  ),
  http.get('*/api/folders', () => HttpResponse.json([])),
  http.get('*/api/assets', () => page(asset())),
  http.get('*/api/assets/search', () => page(asset(['rules.md', 'tone.md']))),
  http.get('*/api/assets/attachments/content', ({ request }) => HttpResponse.text(texts[nameIn(request)])),
  http.put('*/api/assets/attachments', async ({ request }) => {
    const name = nameIn(request)
    if (request.headers.get('If-None-Match') === '*' && name in texts) {
      return HttpResponse.json({ detail: 'An attachment with that name already exists' }, { status: 409 })
    }
    texts[name] = await request.text()
    asked.push(`save ${name}`)
    return HttpResponse.json(asset())
  }),
  http.delete('*/api/assets/attachments', ({ request }) => {
    delete texts[nameIn(request)]
    asked.push(`delete ${nameIn(request)}`)
    return new HttpResponse(null, { status: 204 })
  }),
  http.put('*/api/assets/content', () => {
    version += 1
    asked.push('replace')
    return HttpResponse.json(asset())
  }),
)
beforeAll(() => server.listen({ onUnhandledFrame: 'error' }))
beforeEach(() => {
  texts = { 'rules.md': 'Be friendly' }
  folderTexts = {}
  version = 0
  asked = []
})
afterEach(() => {
  server.resetHandlers()
  vi.restoreAllMocks()
})
afterAll(() => server.close())

async function openDetails() {
  render(<FolderBrowser />)
  fireEvent.click(await screen.findByRole('button', { name: 'brochure.docx' }))
  openTab('Attachments')
}
const attachments = () => within(screen.getByRole('region', { name: 'Attachments' }))
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
const pick = (label: string, ...contents: ConstructorParameters<typeof File>) =>
  fireEvent.change(screen.getByLabelText(label), { target: { files: [new File(...contents)] } })

test('adds an attachment to a file', async () => {
  texts = {}
  await openDetails()
  expect(attachments().getByText('Nothing attached yet')).toBeInTheDocument()

  click('Add attachment')
  type('Attachment name', 'tone.md')
  type('Text', 'Write short sentences')
  click('Save attachment')

  expect(await screen.findByRole('button', { name: 'tone.md' })).toBeInTheDocument()
  expect(screen.getByText('Saved tone.md')).toBeInTheDocument()
  expect(texts).toEqual({ 'tone.md': 'Write short sentences' })
  expect(screen.queryByLabelText('Text')).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Add attachment' })).toHaveFocus()
})

test('does not replace an attachment by adding one with its name, and keeps what was typed', async () => {
  await openDetails()

  click('Add attachment')
  type('Attachment name', 'rules.md')
  type('Text', 'Something else')
  click('Save attachment')

  expect(await screen.findByRole('alert')).toHaveTextContent('An attachment with that name already exists')
  expect(screen.getByLabelText('Text')).toHaveValue('Something else')
  expect(texts).toEqual({ 'rules.md': 'Be friendly' })
})

test('shows an attachment and saves changes to it', async () => {
  await openDetails()

  click('rules.md')
  expect(await screen.findByLabelText('Text')).toHaveValue('Be friendly')
  expect(screen.getByLabelText('Attachment name')).toHaveAttribute('readonly')
  type('Text', 'Be formal')
  click('Save attachment')

  expect(await screen.findByText('Saved rules.md')).toBeInTheDocument()
  expect(texts).toEqual({ 'rules.md': 'Be formal' })
})

test('leaves an attachment alone when editing is cancelled', async () => {
  await openDetails()
  click('rules.md')
  await screen.findByLabelText('Text')
  type('Text', 'Be formal')

  click('Cancel')

  expect(screen.getByRole('button', { name: 'rules.md' })).toBeInTheDocument()
  expect(asked).toEqual([])
})

test('says when an attachment cannot be loaded or saved', async () => {
  server.use(http.get('*/api/assets/attachments/content', () => HttpResponse.error()))
  await openDetails()
  click('rules.md')
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not load the attachment')
  // Saving an empty box would wipe the text that could not be shown.
  expect(screen.queryByLabelText('Text')).not.toBeInTheDocument()

  server.use(http.put('*/api/assets/attachments', () => HttpResponse.error()))
  click('Add attachment')
  type('Attachment name', 'a.md')
  click('Save attachment')
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not save the attachment')
})

test('deletes an attachment after asking', async () => {
  const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValue(true)
  await openDetails()
  click('rules.md')
  await screen.findByLabelText('Text')

  click('Delete attachment')
  expect(asked).toEqual([])
  click('Delete attachment')

  expect(await screen.findByText('Nothing attached yet')).toBeInTheDocument()
  expect(asked).toEqual(['delete rules.md'])
  expect(confirm).toHaveBeenCalledWith('Delete the attachment "rules.md" forever? This cannot be undone.')
})

test('fills in the name and text from a text file, and refuses other files', async () => {
  await openDetails()
  click('Add attachment')

  pick('Load from a text file', [new Uint8Array([0x89, 0x50, 0xff])], 'photo.png')
  expect(await screen.findByRole('alert')).toHaveTextContent('photo.png is not a text file')
  expect(screen.getByLabelText('Attachment name')).toHaveValue('')

  pick('Load from a text file', ['Café rules'], 'house-style.md')
  await waitFor(() => expect(screen.getByLabelText('Text')).toHaveValue('Café rules'))
  expect(screen.getByLabelText('Attachment name')).toHaveValue('house-style.md')
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

test('says in the search results which attachments matched', async () => {
  render(<FolderBrowser />)
  expect(await screen.findByRole('button', { name: 'brochure.docx' })).toBeInTheDocument()
  expect(screen.queryByText(/Found in/)).not.toBeInTheDocument()

  type('Search all files', 'friendly')
  click('Search')

  expect(await screen.findByText('Found in rules.md, tone.md')).toBeInTheDocument()
})

test('replaces the contents of a file after asking, and shows the new picture', async () => {
  const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValue(true)
  await openDetails()
  const picture = () => screen.getByRole('img', { name: 'Thumbnail of brochure.docx' }).getAttribute('src')
  const before = picture()
  openReplace()
  expect(screen.getByRole('button', { name: 'Replace contents' })).toBeDisabled()

  pick('New contents', ['new'], 'v2.docx')
  click('Replace contents')
  expect(asked).toEqual([])
  click('Replace contents')

  expect(await screen.findByText('Contents replaced')).toBeInTheDocument()
  expect(confirm).toHaveBeenCalledWith(
    'Replace the contents of "brochure.docx" with "v2.docx"? The old contents cannot be brought back.',
  )
  // The same address would show the old picture, as the browser keeps it.
  await waitFor(() => expect(picture()).not.toBe(before))
  expect(screen.getByRole('button', { name: 'rules.md' })).toBeInTheDocument()
  openReplace()
  expect(screen.getByRole('button', { name: 'Replace contents' })).toBeDisabled()
})

test('says why the contents could not be replaced', async () => {
  vi.spyOn(window, 'confirm').mockReturnValue(true)
  server.use(http.put('*/api/assets/content', () => HttpResponse.json({ detail: 'Too large' }, { status: 413 })))
  await openDetails()
  openReplace()

  pick('New contents', ['new'], 'v2.docx')
  click('Replace contents')

  expect(await screen.findByRole('alert')).toHaveTextContent('Too large')
  expect(screen.getByRole('button', { name: 'Replace contents' })).toBeEnabled()
})

const folderAttachments = async () => within(await screen.findByRole('region', { name: 'Folder attachments' }))

/** Marketing, with the folder 2026 in it. */
function haveFolders() {
  server.use(
    http.get('*/api/folders', ({ request }) => {
      const parent = new URL(request.url).searchParams.get('parent')
      return HttpResponse.json(parent === '/' ? [{ name: 'Marketing', path: '/Marketing' }] : [])
    }),
  )
}

test('adds an attachment to a folder, and changes and deletes it', async () => {
  haveFolders()
  vi.spyOn(window, 'confirm').mockReturnValue(true)
  render(<FolderBrowser />)
  fireEvent.click(await screen.findByRole('button', { name: 'Marketing' }))

  await openSettings()
  // Closed at first, but it says how many there are.
  const section = await screen.findByRole('button', { name: 'Folder attachments (0)' })
  expect(section).toHaveAttribute('aria-expanded', 'false')
  expect(screen.queryByRole('button', { name: 'Add attachment' })).not.toBeInTheDocument()
  fireEvent.click(section)
  expect(section).toHaveAttribute('aria-expanded', 'true')
  expect((await folderAttachments()).getByText(/also count for every file/)).toBeInTheDocument()

  click('Add attachment')
  type('Attachment name', 'rules.md')
  type('Text', 'British spelling')
  click('Save attachment')
  expect(await screen.findByText('Saved rules.md')).toBeInTheDocument()
  expect(folderTexts).toEqual({ '/Marketing': { 'rules.md': 'British spelling' } })
  expect(await screen.findByRole('button', { name: 'Folder attachments (1)' })).toBeInTheDocument()

  click('rules.md')
  expect(await screen.findByLabelText('Text')).toHaveValue('British spelling')
  click('Delete attachment')
  expect(await screen.findByRole('button', { name: 'Folder attachments (0)' })).toBeInTheDocument()
  expect(folderTexts).toEqual({ '/Marketing': {} })
})

test('says when the attachments of a folder cannot be loaded', async () => {
  server.use(http.get('*/api/folders/attachments', () => HttpResponse.error()))
  render(<FolderBrowser />)
  await openSettings()

  expect(await screen.findByRole('alert')).toHaveTextContent('Cannot load the folder attachments')
})

test('shows what counts for a file from its folders, and opens the folder', async () => {
  haveFolders()
  folderTexts = { '/': { 'top.md': 'x' }, '/Marketing': { 'rules.md': 'British spelling' } }
  await openDetails()

  const list = within(await screen.findByRole('list', { name: 'From folders' }))
  expect(list.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
    'top.md from All assets',
    'rules.md from /Marketing',
  ])

  fireEvent.click(list.getByRole('button', { name: '/Marketing' }))

  expect(await screen.findByLabelText('Folder name')).toHaveValue('Marketing')
  // Open already, as that is what was asked for.
  expect(await (await folderAttachments()).findByRole('button', { name: 'rules.md' })).toBeInTheDocument()
})

test('opens the attachments of the folder that is already open', async () => {
  folderTexts = { '/': { 'top.md': 'x' } }
  await openDetails()

  fireEvent.click(within(await screen.findByRole('list', { name: 'From folders' })).getByRole('button', { name: 'All assets' }))

  expect(await (await folderAttachments()).findByRole('button', { name: 'top.md' })).toBeInTheDocument()
})

test('shows a change to a folder in the details of a file that is open', async () => {
  await openDetails()
  expect(screen.queryByRole('list', { name: 'From folders' })).not.toBeInTheDocument()

  await openSettings()
  fireEvent.click(await screen.findByRole('button', { name: 'Folder attachments (0)' }))
  fireEvent.click((await folderAttachments()).getByRole('button', { name: 'Add attachment' }))
  type('Attachment name', 'new.md')
  click('Save attachment')

  expect(await screen.findByRole('list', { name: 'From folders' })).toHaveTextContent('new.md from All assets')
})

test('says when it cannot tell what counts for a file from its folders', async () => {
  server.use(http.get('*/api/assets/attachments/applying', () => HttpResponse.error()))
  await openDetails()

  expect(await screen.findByRole('alert')).toHaveTextContent('Cannot load what is attached to the folders')
})

test('shows folders that match a search, and opens one with its attachments', async () => {
  haveFolders()
  folderTexts = { '/Marketing': { 'rules.md': 'British spelling' } }
  server.use(
    http.get('*/api/assets/search', () =>
      HttpResponse.json({
        items: [],
        total: 0,
        offset: 0,
        limit: 20,
        folders: [{ name: 'Marketing', path: '/Marketing', foundIn: ['rules.md'] }],
      }),
    ),
  )
  render(<FolderBrowser />)
  type('Search all files', 'spelling')
  click('Search')

  const list = within(await screen.findByRole('list', { name: 'Folders found' }))
  expect(list.getByRole('listitem')).toHaveTextContent('/Marketing Found in rules.md')
  expect(screen.getByText('No files match')).toBeInTheDocument()

  fireEvent.click(list.getByRole('button', { name: '/Marketing' }))

  expect(await screen.findByLabelText('Folder name')).toHaveValue('Marketing')
  expect(await (await folderAttachments()).findByRole('button', { name: 'rules.md' })).toBeInTheDocument()
})
