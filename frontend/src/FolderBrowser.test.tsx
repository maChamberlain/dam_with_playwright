import { fireEvent, render, screen } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'
import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from 'vitest'
import FolderBrowser from './FolderBrowser.tsx'

type Folder = { name: string; path: string }
let folders: Record<string, Folder[]>

const server = setupServer(
  http.get('*/api/folders', ({ request }) => {
    const parent = new URL(request.url).searchParams.get('parent')!
    return HttpResponse.json(folders[parent] ?? [])
  }),
  http.post('*/api/folders', async ({ request }) => {
    const { parent, name } = (await request.json()) as { parent: string; name: string }
    if (folders[parent]?.some((folder) => folder.name === name)) {
      return HttpResponse.json({ detail: 'A folder with that name already exists' }, { status: 409 })
    }
    const folder = { name, path: `${parent === '/' ? '' : parent}/${name}` }
    folders[parent] = [...(folders[parent] ?? []), folder]
    return HttpResponse.json(folder, { status: 201 })
  }),
)
beforeAll(() => server.listen({ onUnhandledFrame: 'error' }))
beforeEach(() => {
  folders = {
    '/': [{ name: 'Marketing', path: '/Marketing' }],
    '/Marketing': [{ name: '2026', path: '/Marketing/2026' }],
  }
})
afterEach(() => server.resetHandlers())
afterAll(() => server.close())

function createFolder(name: string) {
  fireEvent.change(screen.getByLabelText('New folder name'), { target: { value: name } })
  fireEvent.click(screen.getByRole('button', { name: 'Create folder' }))
}

test('shows loading, then the folders', async () => {
  render(<FolderBrowser />)

  expect(screen.getByText('Loading folders…')).toBeInTheDocument()
  expect(await screen.findByRole('button', { name: 'Marketing' })).toBeInTheDocument()
})

test('opens a folder and goes back through the breadcrumb', async () => {
  render(<FolderBrowser />)

  fireEvent.click(await screen.findByRole('button', { name: 'Marketing' }))
  expect(await screen.findByRole('button', { name: '2026' })).toBeInTheDocument()

  fireEvent.click(screen.getByRole('button', { name: 'All assets' }))
  expect(await screen.findByRole('button', { name: 'Marketing' })).toBeInTheDocument()
})

test('says when a folder is empty, then creates a folder in it', async () => {
  folders = { '/': [] }
  render(<FolderBrowser />)
  expect(await screen.findByText('No folders yet')).toBeInTheDocument()

  createFolder('Logos')

  expect(await screen.findByRole('button', { name: 'Logos' })).toBeInTheDocument()
  expect(screen.getByLabelText('New folder name')).toHaveValue('')
})

test('shows why a folder could not be created and keeps the name', async () => {
  render(<FolderBrowser />)
  await screen.findByRole('button', { name: 'Marketing' })

  createFolder('Marketing')

  expect(await screen.findByRole('alert')).toHaveTextContent('A folder with that name already exists')
  expect(screen.getByLabelText('New folder name')).toHaveValue('Marketing')
})

test('shows when folders cannot be loaded', async () => {
  server.use(http.get('*/api/folders', () => HttpResponse.error()))
  render(<FolderBrowser />)

  expect(await screen.findByRole('alert')).toHaveTextContent('Cannot load folders')
})
