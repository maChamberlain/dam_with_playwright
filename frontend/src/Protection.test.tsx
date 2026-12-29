import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'
import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from 'vitest'
import FolderBrowser from './FolderBrowser.tsx'
import { openNewFolder, openSettings, openTab } from './test-steps.ts'

// What is protected by itself. As on the server, a folder also protects what is in it.
let marked: string[]
const rules = [{ name: 'rules.md', type: 'text/markdown', size: 4 }]

function protectedBy(path: string) {
  return [...marked].sort().find((mark) => `${path}/`.startsWith(`${mark}/`)) ?? null
}
const asset = (path: string) => ({
  name: path.slice(path.lastIndexOf('/') + 1),
  path,
  mimeType: 'text/plain',
  size: 5,
  thumbnail: 'none',
  title: 'Spring',
  description: '',
  tags: [],
  modified: '2026-12-28T10:00:00Z',
  attachments: rules,
  foundIn: [],
  protectedBy: protectedBy(path),
})
const folder = (path: string) => ({ name: path.slice(1), path, protectedBy: protectedBy(path) })
const pathIn = (request: Request) => new URL(request.url).searchParams.get('path')!
async function mark(request: Request) {
  const path = pathIn(request)
  const { protected: on } = (await request.json()) as { protected: boolean }
  marked = on ? [...marked, path] : marked.filter((each) => each !== path)
  return path
}

const server = setupServer(
  http.get('*/api/folders', ({ request }) =>
    HttpResponse.json(new URL(request.url).searchParams.get('parent') === '/' ? [folder('/Brand'), folder('/Open')] : []),
  ),
  http.get('*/api/folders/protection', ({ request }) => HttpResponse.json({ protectedBy: protectedBy(pathIn(request)) })),
  http.put('*/api/folders/protection', async ({ request }) => HttpResponse.json(folder(await mark(request)))),
  http.put('*/api/assets/protection', async ({ request }) => HttpResponse.json(asset(await mark(request)))),
  http.get('*/api/folders/attachments', () => HttpResponse.json(rules)),
  http.get('*/api/assets/attachments/applying', () => HttpResponse.json([])),
  http.get('*/api/assets/attachments/content', () => HttpResponse.text('keep')),
  http.get('*/api/assets', ({ request }) => {
    const where = new URL(request.url).searchParams.get('folder')
    const items = where === '/' ? [asset('/a.txt'), asset('/Brand/logo.txt')] : where === '/Brand' ? [asset('/Brand/logo.txt')] : []
    return HttpResponse.json({ items, total: items.length, offset: 0, limit: 20 })
  }),
)
beforeAll(() => server.listen({ onUnhandledFrame: 'error' }))
beforeEach(() => {
  marked = []
})
afterEach(() => server.resetHandlers())
afterAll(() => server.close())

const details = () => within(screen.getByRole('complementary', { name: 'File details' }))
const folders = () => within(screen.getByRole('region', { name: 'Folder list' }))
const settings = () => within(screen.getByRole('region', { name: 'Folder settings' }))
const row = (name: string) => screen.findByRole('row', { name: new RegExp(name) })

async function openFile(name: string) {
  render(<FolderBrowser />)
  fireEvent.click(await screen.findByRole('button', { name }))
}
async function openFolder(name: string) {
  render(<FolderBrowser />)
  fireEvent.click(await screen.findByRole('button', { name }))
}

test('protects a file, which leaves nothing to change it with, and frees it again', async () => {
  await openFile('a.txt')
  openTab('Access')
  const box = details().getByRole('checkbox', { name: 'Protect file' })
  expect(box).not.toBeChecked()

  fireEvent.click(box)

  expect(await screen.findByText(/until you turn this off/)).toBeInTheDocument()
  expect(box).toBeChecked()
  expect(await row('a.txt')).toHaveTextContent('Protected')
  for (const name of ['Save', 'Rename or move file', 'Replace contents', 'Delete file', 'Add attachment']) {
    expect(details().queryByRole('button', { name, hidden: true })).not.toBeInTheDocument()
  }
  expect(details().getByLabelText('Title')).toHaveValue('Spring')
  expect(details().getByLabelText('Title')).toHaveAttribute('readonly')
  expect(details().getByRole('link', { name: 'Download' })).toBeInTheDocument()

  fireEvent.click(box)

  expect(await details().findByRole('button', { name: 'Delete file' })).toBeInTheDocument()
  await waitFor(async () => expect(await row('a.txt')).not.toHaveTextContent('Protected'))
})

test('the attachments of a protected file can be read but not changed', async () => {
  marked = ['/a.txt']
  await openFile('a.txt')

  openTab('Attachments')
  fireEvent.click(details().getByRole('button', { name: 'rules.md' }))

  const text = await details().findByRole('textbox', { name: 'Text' })
  expect(text).toHaveValue('keep')
  expect(text).toHaveAttribute('readonly')
  expect(details().queryByRole('button', { name: 'Save attachment' })).not.toBeInTheDocument()
  expect(details().queryByRole('button', { name: 'Delete attachment' })).not.toBeInTheDocument()
  expect(details().queryByLabelText('Load from a text file')).not.toBeInTheDocument()
  fireEvent.click(details().getByRole('button', { name: 'Close attachment' }))
  expect(await details().findByRole('button', { name: 'rules.md' })).toBeInTheDocument()
})

test('says which folder protects a file, and does not offer to free it there', async () => {
  marked = ['/Brand']
  await openFile('logo.txt')

  // Said beside the name, as the reason why the buttons are gone is in another tab.
  expect(details().getByText('Protected')).toBeInTheDocument()
  openTab('Access')
  expect(details().getByText('Protected by the folder /Brand. Turn it off there.')).toBeInTheDocument()
  expect(details().queryByRole('checkbox', { name: 'Protect file' })).not.toBeInTheDocument()
  expect(details().queryByRole('button', { name: 'Delete file' })).not.toBeInTheDocument()
})

test('protects the open folder, which then takes nothing new', async () => {
  await openFolder('Brand')
  openNewFolder()
  await openSettings()
  const box = await settings().findByRole('checkbox', { name: 'Protect folder and everything in it' })
  const place = screen.getByRole('navigation', { name: 'Breadcrumb' }).parentElement
  expect(within(place!).queryByText('Protected')).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Upload' })).toBeInTheDocument()

  fireEvent.click(box)

  expect(await screen.findByText(/until you turn this off/)).toBeInTheDocument()
  expect(box).toBeChecked()
  // Also said beside the path, for when the settings are closed.
  expect(within(place!).getByText('Protected')).toBeInTheDocument()
  for (const name of ['New folder', 'Create folder', 'Rename or move folder', 'Delete folder', 'Upload', 'Add attachment']) {
    expect(screen.queryByRole('button', { name, hidden: true })).not.toBeInTheDocument()
  }
  await waitFor(async () => expect(await row('logo.txt')).toHaveTextContent('Protected'))

  fireEvent.click(box)

  expect(await settings().findByRole('button', { name: 'Delete folder' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Upload' })).toBeInTheDocument()
})

test('marks the protected folders in the list, and has no switch for All assets', async () => {
  marked = ['/Brand']
  render(<FolderBrowser />)

  const brand = (await folders().findByRole('button', { name: 'Brand' })).closest('li')
  expect(brand).toHaveTextContent('Protected')
  expect(folders().getByRole('button', { name: 'Open' }).closest('li')).not.toHaveTextContent('Protected')
  await openSettings()
  expect(settings().queryByRole('checkbox', { name: /Protect folder/ })).not.toBeInTheDocument()
})

test('says why protecting did not work, and stays as it was', async () => {
  server.use(
    http.put('*/api/assets/protection', () => HttpResponse.json({ detail: 'File not found' }, { status: 404 })),
  )
  await openFile('a.txt')
  openTab('Access')
  const box = details().getByRole('checkbox', { name: 'Protect file' })

  fireEvent.click(box)

  // The tick shows at once, and goes again when it is refused.
  expect(box).toBeChecked()
  expect(await details().findByRole('alert')).toHaveTextContent('File not found')
  expect(box).not.toBeChecked()
  expect(details().getByRole('button', { name: 'Delete file' })).toBeInTheDocument()
})
