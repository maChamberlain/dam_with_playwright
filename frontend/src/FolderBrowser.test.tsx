import { fireEvent, render, screen } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'
import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from 'vitest'
import FolderBrowser from './FolderBrowser.tsx'

type Folder = { name: string; path: string }
let folders: Record<string, Folder[]>
let uploadedTo: string[]
let files: Record<string, string[]>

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
  http.get('*/api/assets', ({ request }) => {
    const params = new URL(request.url).searchParams
    const folder = params.get('folder')!
    const offset = Number(params.get('offset'))
    const limit = Number(params.get('limit'))
    const names = files[folder] ?? []
    const items = names.slice(offset, offset + limit).map((name) => ({
      name,
      path: `${folder === '/' ? '' : folder}/${name}`,
      mimeType: 'image/png',
      size: 2048,
      thumbnail: 'none',
    }))
    return HttpResponse.json({ items, total: names.length, offset, limit })
  }),
  http.post('*/api/assets', async ({ request }) => {
    const form = await request.text()
    const folder = /name="folder"\r\n\r\n(.*)\r\n/.exec(form)![1]
    uploadedTo.push(folder)
    const name = 'logo.png'
    files[folder] = [...(files[folder] ?? []), name]
    const path = `${folder === '/' ? '' : folder}/${name}`
    return HttpResponse.json({ name, path, mimeType: 'image/png', size: 3 }, { status: 201 })
  }),
)
beforeAll(() => server.listen({ onUnhandledFrame: 'error' }))
beforeEach(() => {
  uploadedTo = []
  files = {}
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

function chooseFile() {
  const file = new File(['png'], 'logo.png', { type: 'image/png' })
  fireEvent.change(screen.getByLabelText('File'), { target: { files: [file] } })
}

const uploadButton = () => screen.getByRole('button', { name: 'Upload' })

test('uploads the chosen file into the open folder', async () => {
  render(<FolderBrowser />)
  fireEvent.click(await screen.findByRole('button', { name: 'Marketing' }))
  expect(uploadButton()).toBeDisabled()

  chooseFile()
  fireEvent.click(uploadButton())

  expect(await screen.findByText('Uploaded logo.png')).toBeInTheDocument()
  expect(uploadedTo).toEqual(['/Marketing'])
  expect(uploadButton()).toBeDisabled()
})

test('shows that an upload is in progress', async () => {
  server.use(http.post('*/api/assets', () => new Promise<never>(() => {})))
  render(<FolderBrowser />)

  chooseFile()
  fireEvent.click(uploadButton())

  expect(await screen.findByRole('button', { name: 'Uploading…' })).toBeDisabled()
})

test('shows why a file could not be uploaded', async () => {
  server.use(
    http.post('*/api/assets', () =>
      HttpResponse.json({ detail: 'A file with that name already exists' }, { status: 409 }),
    ),
  )
  render(<FolderBrowser />)

  chooseFile()
  fireEvent.click(uploadButton())

  expect(await screen.findByRole('alert')).toHaveTextContent('A file with that name already exists')
  expect(uploadButton()).toBeEnabled()
})

const numbered = (count: number) =>
  Array.from({ length: count }, (_, index) => `photo-${String(index + 1).padStart(2, '0')}.png`)

test('lists the files of the open folder with their type and size', async () => {
  files = { '/Marketing': ['brief.png'] }
  render(<FolderBrowser />)
  expect(await screen.findByText('No files yet')).toBeInTheDocument()

  fireEvent.click(screen.getByRole('button', { name: 'Marketing' }))

  expect(await screen.findByRole('row', { name: 'brief.png image/png 2 KB' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Next page' })).not.toBeInTheDocument()
})

test('pages through the files and starts at the first page in another folder', async () => {
  files = { '/': numbered(21), '/Marketing': numbered(21) }
  render(<FolderBrowser />)
  expect(await screen.findByText('1–20 of 21')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Previous page' })).toBeDisabled()

  fireEvent.click(screen.getByRole('button', { name: 'Next page' }))
  expect(await screen.findByText('21–21 of 21')).toBeInTheDocument()
  expect(screen.getByRole('cell', { name: 'photo-21.png' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Next page' })).toBeDisabled()

  fireEvent.click(screen.getByRole('button', { name: 'Marketing' }))
  expect(await screen.findByText('1–20 of 21')).toBeInTheDocument()
})

test('shows a file in the list once it is uploaded', async () => {
  render(<FolderBrowser />)
  await screen.findByText('No files yet')

  chooseFile()
  fireEvent.click(uploadButton())

  expect(await screen.findByRole('cell', { name: 'logo.png' })).toBeInTheDocument()
})

test('shows when files cannot be loaded', async () => {
  server.use(http.get('*/api/assets', () => HttpResponse.error()))
  render(<FolderBrowser />)

  expect(await screen.findByRole('alert')).toHaveTextContent('Cannot load files')
})

const asset = (thumbnail: string) => ({
  name: 'photo one.png',
  path: '/photo one.png',
  mimeType: 'image/png',
  size: 2048,
  thumbnail,
})

/** Answers the file list with each thumbnail status in turn, then repeats the last. */
function listWithThumbnails(...statuses: string[]) {
  server.use(
    http.get('*/api/assets', () => {
      const status = statuses.length > 1 ? statuses.shift()! : statuses[0]
      return HttpResponse.json({ items: [asset(status)], total: 1, offset: 0, limit: 20 })
    }),
  )
}

test('shows the thumbnail of an image', async () => {
  listWithThumbnails('ready')
  render(<FolderBrowser />)

  expect(await screen.findByRole('img', { name: 'Thumbnail of photo one.png' })).toHaveAttribute(
    'src',
    '/api/assets/thumbnail?path=%2Fphoto+one.png',
  )
})

test('checks again until a thumbnail has been generated', async () => {
  listWithThumbnails('pending', 'pending', 'ready')
  render(<FolderBrowser />)

  expect(await screen.findByText('Making thumbnail…')).toBeInTheDocument()

  expect(await screen.findByRole('img', {}, { timeout: 4000 })).toBeInTheDocument()
  expect(screen.queryByText('Making thumbnail…')).not.toBeInTheDocument()
})

test('says when a thumbnail could not be made', async () => {
  listWithThumbnails('failed')
  render(<FolderBrowser />)

  expect(await screen.findByText('No preview')).toBeInTheDocument()
})
