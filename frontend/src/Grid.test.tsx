import { fireEvent, render, screen, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'
import { afterAll, afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest'
import FolderBrowser from './FolderBrowser.tsx'

const file = (path: string, more = {}) => ({
  name: path.slice(path.lastIndexOf('/') + 1),
  path,
  mimeType: 'image/png',
  size: 2048,
  thumbnail: 'ready',
  title: '',
  description: '',
  tags: [],
  attachments: [],
  foundIn: [],
  ...more,
})
let files: ReturnType<typeof file>[]

function page(request: Request) {
  const params = new URL(request.url).searchParams
  const offset = Number(params.get('offset'))
  const limit = Number(params.get('limit'))
  return HttpResponse.json({ items: files.slice(offset, offset + limit), total: files.length, offset, limit })
}

const server = setupServer(
  http.get('*/api/folders/protection', () => HttpResponse.json({ protectedBy: null })),
  http.get('*/api/folders/attachments', () => HttpResponse.json([])),
  http.get('*/api/assets/attachments/applying', () => HttpResponse.json([])),
  http.get('*/api/folders', ({ request }) =>
    HttpResponse.json(
      new URL(request.url).searchParams.get('parent') === '/' ? [{ name: 'Marketing', path: '/Marketing' }] : [],
    ),
  ),
  http.get('*/api/assets', ({ request }) => page(request)),
  http.get('*/api/assets/search', ({ request }) => page(request)),
)
beforeAll(() => server.listen({ onUnhandledFrame: 'error' }))
beforeEach(() => {
  files = [file('/Marketing/a.png'), file('/Marketing/b.png')]
})
afterEach(() => {
  server.resetHandlers()
  vi.restoreAllMocks()
  localStorage.clear()
})
afterAll(() => server.close())

const view = (name: string) => screen.getByRole('button', { name })
const grid = () => screen.findByRole('list', { name: 'Files' })
const card = async (name: string) =>
  (await screen.findByRole('button', { name })).closest('li') as HTMLLIElement

async function showGrid() {
  await screen.findByRole('table')
  fireEvent.click(view('Grid'))
}

test('opens in the list, and shows the same files in a grid', async () => {
  render(<FolderBrowser />)
  await screen.findByRole('table', { name: 'Files' })
  expect(view('List')).toHaveAttribute('aria-pressed', 'true')
  expect(view('Grid')).toHaveAttribute('aria-pressed', 'false')

  fireEvent.click(view('Grid'))

  expect(within(await grid()).getAllByRole('listitem')).toHaveLength(2)
  expect(screen.queryByRole('table')).not.toBeInTheDocument()
  expect(view('Grid')).toHaveAttribute('aria-pressed', 'true')
  const first = within(await card('a.png'))
  expect(first.getByRole('img', { name: 'Thumbnail of a.png' })).toBeInTheDocument()
  // Under All assets, each one says where it is.
  expect(first.getByText('/Marketing')).toBeInTheDocument()
  expect(first.getByText('2 KB')).toBeInTheDocument()

  fireEvent.click(view('List'))
  expect(screen.getByRole('table', { name: 'Files' })).toBeInTheDocument()
})

test('remembers the choice, also in another folder and on the next visit', async () => {
  const first = render(<FolderBrowser />)
  await showGrid()
  fireEvent.click(screen.getByRole('button', { name: 'Marketing' }))
  expect(await grid()).toBeInTheDocument()

  first.unmount()
  render(<FolderBrowser />)

  expect(await grid()).toBeInTheDocument()
})

test('works for this visit when the browser keeps nothing', async () => {
  const refuse = () => {
    throw new DOMException('Not allowed', 'SecurityError')
  }
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(refuse)
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(refuse)
  render(<FolderBrowser />)

  await showGrid()
  fireEvent.click(screen.getByRole('button', { name: 'Marketing' }))

  expect(await grid()).toBeInTheDocument()
})

test('opens a file from the grid, marks it, and gives the focus back', async () => {
  render(<FolderBrowser />)
  await showGrid()

  fireEvent.click(screen.getByRole('checkbox', { name: 'Select a.png' }))
  expect(screen.queryByRole('complementary')).not.toBeInTheDocument()

  // Anywhere on it but the checkbox.
  fireEvent.click(screen.getByRole('img', { name: 'Thumbnail of a.png' }))
  expect(screen.getByRole('complementary', { name: 'File details' })).toBeInTheDocument()
  expect(view('a.png')).toHaveAttribute('aria-current', 'true')
  expect(view('b.png')).not.toHaveAttribute('aria-current')

  fireEvent.click(view('Close'))
  expect(view('a.png')).toHaveFocus()
})

test('keeps the page, the ticks and the open file when the view changes', async () => {
  files = Array.from({ length: 21 }, (_, index) => file(`/photo-${index + 1}.png`))
  render(<FolderBrowser />)
  await showGrid()

  fireEvent.click(screen.getByRole('checkbox', { name: 'Select all files on this page' }))
  expect(screen.getByText('20 selected')).toBeInTheDocument()
  fireEvent.click(view('Next page'))
  fireEvent.click(await screen.findByRole('checkbox', { name: 'Select photo-21.png' }))
  fireEvent.click(view('photo-21.png'))

  fireEvent.click(view('List'))

  expect(screen.getByText('21–21 of 21')).toBeInTheDocument()
  expect(screen.getByRole('checkbox', { name: 'Select photo-21.png' })).toBeChecked()
  expect(view('photo-21.png')).toHaveAttribute('aria-current', 'true')
  expect(screen.getByRole('complementary', { name: 'File details' })).toBeInTheDocument()
})

test('says in the grid what matched, what is protected, and why there is no preview', async () => {
  files = [
    file('/Marketing/a.png', { foundIn: ['rules.md'], protectedBy: '/Marketing' }),
    file('/b.png', { thumbnail: 'failed' }),
    file('/c.pdf', { thumbnail: 'none', mimeType: 'application/pdf' }),
  ]
  render(<FolderBrowser />)
  await showGrid()
  fireEvent.change(screen.getByLabelText('Search all files'), { target: { value: 'rules' } })
  fireEvent.click(view('Search'))

  expect(await screen.findByRole('list', { name: 'Search results' })).toBeInTheDocument()
  expect(await card('a.png')).toHaveTextContent('Found in rules.md')
  expect(await card('a.png')).toHaveTextContent('Protected')
  expect(await card('b.png')).toHaveTextContent('No preview')
  expect(await card('c.pdf')).toHaveTextContent('application/pdf')
  // In place of a picture. The name already says it to a screen reader.
  expect(within(await card('c.pdf')).getByText('PDF')).toHaveAttribute('aria-hidden', 'true')
})
