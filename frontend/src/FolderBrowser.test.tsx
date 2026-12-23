import { fireEvent, render, screen } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'
import { afterAll, afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest'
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
      title: '',
      description: '',
      tags: [],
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
afterEach(() => {
  server.resetHandlers()
  vi.restoreAllMocks()
})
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
  title: '',
  description: '',
  tags: [],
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

type Saved = { path: string | null; body: unknown }

/** One file whose metadata can be saved, as the backend would. */
function editableFile() {
  let stored = { ...asset('none'), title: 'Old title', tags: ['brand'] }
  const saved: Saved[] = []
  server.use(
    http.get('*/api/assets', () => HttpResponse.json({ items: [stored], total: 1, offset: 0, limit: 20 })),
    http.put('*/api/assets/metadata', async ({ request }) => {
      const body = (await request.json()) as { title: string; description: string; tags: string[] }
      saved.push({ path: new URL(request.url).searchParams.get('path'), body })
      stored = { ...stored, ...body }
      return HttpResponse.json(stored)
    }),
  )
  return saved
}

async function openDetails() {
  render(<FolderBrowser />)
  fireEvent.click(await screen.findByRole('button', { name: 'photo one.png' }))
}

const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } })

test('shows the details of a file and saves changes to them', async () => {
  const saved = editableFile()
  await openDetails()
  expect(screen.getByLabelText('Title')).toHaveValue('Old title')
  expect(screen.getByLabelText('Description')).toHaveValue('')
  expect(screen.getByLabelText('Tags')).toHaveValue('brand')

  type('Title', 'Team photo')
  type('Description', 'At the office')
  type('Tags', 'brand, people, ')
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))

  expect(await screen.findByText('Saved')).toBeInTheDocument()
  expect(saved).toEqual([
    {
      path: '/photo one.png',
      body: { title: 'Team photo', description: 'At the office', tags: ['brand', 'people'] },
    },
  ])

  fireEvent.click(screen.getByRole('button', { name: 'Close' }))
  expect(screen.queryByLabelText('Title')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'photo one.png' }))
  expect(screen.getByLabelText('Title')).toHaveValue('Team photo')
})

test('shows why details could not be saved and keeps what was typed', async () => {
  editableFile()
  server.use(
    http.put('*/api/assets/metadata', () =>
      HttpResponse.json({ detail: 'The title can be at most 200 characters' }, { status: 400 }),
    ),
  )
  await openDetails()

  type('Title', 'Too long')
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))

  expect(await screen.findByRole('alert')).toHaveTextContent('The title can be at most 200 characters')
  expect(screen.getByLabelText('Title')).toHaveValue('Too long')
})

/** Answers the confirmation dialog, and returns it to check what was asked. */
const answerConfirm = (answer: boolean) => vi.spyOn(window, 'confirm').mockReturnValue(answer)

function acceptDeletes() {
  const deleted: string[] = []
  server.use(
    http.delete('*/api/assets', ({ request }) => {
      const path = new URL(request.url).searchParams.get('path')!
      deleted.push(path)
      files['/'] = files['/'].filter((name) => `/${name}` !== path)
      return new HttpResponse(null, { status: 204 })
    }),
    http.delete('*/api/folders', ({ request }) => {
      const params = new URL(request.url).searchParams
      deleted.push(`${params.get('path')} recursive=${params.get('recursive')}`)
      folders['/'] = []
      return new HttpResponse(null, { status: 204 })
    }),
  )
  return deleted
}

test('deletes a file after asking', async () => {
  files = { '/': ['old.png'] }
  const deleted = acceptDeletes()
  const confirm = answerConfirm(true)
  render(<FolderBrowser />)
  fireEvent.click(await screen.findByRole('button', { name: 'old.png' }))

  fireEvent.click(screen.getByRole('button', { name: 'Delete file' }))

  expect(await screen.findByText('No files yet')).toBeInTheDocument()
  expect(confirm).toHaveBeenCalledWith('Delete "old.png"? This cannot be undone.')
  expect(deleted).toEqual(['/old.png'])
})

test('goes back a page after deleting the only file on the last one', async () => {
  files = { '/': numbered(21) }
  acceptDeletes()
  answerConfirm(true)
  render(<FolderBrowser />)
  fireEvent.click(await screen.findByRole('button', { name: 'Next page' }))
  fireEvent.click(await screen.findByRole('button', { name: 'photo-21.png' }))

  fireEvent.click(screen.getByRole('button', { name: 'Delete file' }))

  expect(await screen.findByRole('button', { name: 'photo-20.png' })).toBeInTheDocument()
})

test('deletes the open folder after asking, and goes to its parent', async () => {
  const deleted = acceptDeletes()
  const confirm = answerConfirm(true)
  render(<FolderBrowser />)
  await screen.findByRole('button', { name: 'Marketing' })
  expect(screen.queryByRole('button', { name: 'Delete folder' })).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Marketing' }))

  fireEvent.click(await screen.findByRole('button', { name: 'Delete folder' }))

  expect(await screen.findByText('No folders yet')).toBeInTheDocument()
  expect(confirm).toHaveBeenCalledWith(
    'Delete the folder "Marketing" and everything in it? This cannot be undone.',
  )
  expect(deleted).toEqual(['/Marketing recursive=true'])
})

test('deletes nothing when the answer is no', async () => {
  files = { '/': ['keep.png'] }
  const deleted = acceptDeletes()
  answerConfirm(false)
  render(<FolderBrowser />)
  fireEvent.click(await screen.findByRole('button', { name: 'keep.png' }))
  fireEvent.click(screen.getByRole('button', { name: 'Delete file' }))
  fireEvent.click(screen.getByRole('button', { name: 'Marketing' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Delete folder' }))

  expect(deleted).toEqual([])
})

test('shows when something could not be deleted', async () => {
  server.use(http.delete('*/api/folders', () => HttpResponse.error()))
  answerConfirm(true)
  render(<FolderBrowser />)
  fireEvent.click(await screen.findByRole('button', { name: 'Marketing' }))

  fireEvent.click(await screen.findByRole('button', { name: 'Delete folder' }))

  expect(await screen.findByRole('alert')).toHaveTextContent('Could not delete the folder')
})

test('offers to download a file, without a full size view unless it is an image', async () => {
  listWithThumbnails('none')
  await openDetails()

  expect(screen.getByRole('link', { name: 'Download' })).toHaveAttribute(
    'href',
    '/api/assets/content?path=%2Fphoto+one.png',
  )
  expect(screen.queryByRole('link', { name: 'Open full size' })).not.toBeInTheDocument()
})

test('offers to open an image at full size in a new tab', async () => {
  listWithThumbnails('ready')
  await openDetails()

  const link = screen.getByRole('link', { name: 'Open full size' })
  expect(link).toHaveAttribute('href', '/api/assets/content?path=%2Fphoto+one.png&view=true')
  expect(link).toHaveAttribute('target', '_blank')
})

/** Stands in for the server's two move endpoints, and records what was asked. */
function acceptMoves() {
  const moved: unknown[] = []
  const join = (folder: string, name: string) => `${folder === '/' ? '' : folder}/${name}`
  server.use(
    http.post('*/api/assets/move', async ({ request }) => {
      const path = new URL(request.url).searchParams.get('path')!
      const to = (await request.json()) as { folder: string; name: string }
      moved.push({ path, ...to })
      files['/'] = files['/'].filter((name) => `/${name}` !== path)
      files[to.folder] = [...(files[to.folder] ?? []), to.name]
      return HttpResponse.json({
        name: to.name,
        path: join(to.folder, to.name),
        mimeType: 'image/png',
        size: 2048,
        thumbnail: 'none',
        title: '',
        description: '',
        tags: [],
      })
    }),
    http.post('*/api/folders/move', async ({ request }) => {
      const path = new URL(request.url).searchParams.get('path')!
      const to = (await request.json()) as { folder: string; name: string }
      moved.push({ path, ...to })
      const folder = { name: to.name, path: join(to.folder, to.name) }
      folders['/'] = folders['/'].filter((existing) => existing.path !== path)
      folders[to.folder] = [...(folders[to.folder] ?? []), folder]
      return HttpResponse.json(folder)
    }),
  )
  return moved
}

async function openFile(name: string) {
  render(<FolderBrowser />)
  fireEvent.click(await screen.findByRole('button', { name }))
}

test('renames a file and keeps its details open', async () => {
  files = { '/': ['old.png'] }
  const moved = acceptMoves()
  await openFile('old.png')
  expect(screen.getByLabelText('File name')).toHaveValue('old.png')
  expect(screen.getByLabelText('In folder')).toHaveValue('/')

  type('File name', 'new.png')
  fireEvent.click(screen.getByRole('button', { name: 'Rename or move file' }))

  expect(await screen.findByRole('form', { name: 'Details of new.png' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'new.png' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'old.png' })).not.toBeInTheDocument()
  expect(moved).toEqual([{ path: '/old.png', folder: '/', name: 'new.png' }])
})

test('moves a file to another folder and says where it went', async () => {
  files = { '/': ['old.png'] }
  acceptMoves()
  await openFile('old.png')

  type('In folder', '/Marketing')
  fireEvent.click(screen.getByRole('button', { name: 'Rename or move file' }))

  expect(await screen.findByText('No files yet')).toBeInTheDocument()
  expect(screen.getByText('Moved to /Marketing/old.png')).toBeInTheDocument()
})

test('shows why a file could not be moved and keeps what was typed', async () => {
  files = { '/': ['old.png'] }
  server.use(
    http.post('*/api/assets/move', () =>
      HttpResponse.json({ detail: 'A file with that name already exists' }, { status: 409 }),
    ),
  )
  await openFile('old.png')

  type('File name', 'taken.png')
  fireEvent.click(screen.getByRole('button', { name: 'Rename or move file' }))

  expect(await screen.findByRole('alert')).toHaveTextContent('A file with that name already exists')
  expect(screen.getByLabelText('File name')).toHaveValue('taken.png')
})

test('renames or moves the open folder, and stays in it', async () => {
  const moved = acceptMoves()
  render(<FolderBrowser />)
  await screen.findByRole('button', { name: 'Marketing' })
  expect(screen.queryByLabelText('Folder name')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Marketing' }))
  await screen.findByRole('button', { name: '2026' })
  expect(screen.getByLabelText('Folder name')).toHaveValue('Marketing')
  expect(screen.getByLabelText('Inside folder')).toHaveValue('/')

  type('Folder name', 'Brand')
  fireEvent.click(screen.getByRole('button', { name: 'Rename or move folder' }))

  expect(await screen.findByRole('button', { name: 'Brand' })).toBeInTheDocument()
  expect(screen.getByLabelText('Folder name')).toHaveValue('Brand')
  expect(moved).toEqual([{ path: '/Marketing', folder: '/', name: 'Brand' }])
})

/** Stands in for the search endpoint: matches the names of the files in every folder. */
function acceptSearches() {
  server.use(
    http.get('*/api/assets/search', ({ request }) => {
      const params = new URL(request.url).searchParams
      const offset = Number(params.get('offset'))
      const limit = Number(params.get('limit'))
      const found = Object.entries(files)
        .flatMap(([folder, names]) =>
          names.map((name) => ({ name, path: `${folder === '/' ? '' : folder}/${name}` })),
        )
        .filter((file) => file.name.includes(params.get('q')!))
      const items = found.slice(offset, offset + limit).map((file) => ({
        ...file,
        mimeType: 'image/png',
        size: 2048,
        thumbnail: 'none',
        title: '',
        description: '',
        tags: [],
      }))
      return HttpResponse.json({ items, total: found.length, offset, limit })
    }),
  )
}

function search(text: string) {
  type('Search all files', text)
  fireEvent.click(screen.getByRole('button', { name: 'Search' }))
}

test('searches every folder, shows where each file is, and goes back', async () => {
  files = { '/': ['logo.png', 'notes.txt'], '/Marketing': ['logo-old.png'] }
  acceptSearches()
  render(<FolderBrowser />)

  search('logo')

  expect(await screen.findByRole('button', { name: 'logo-old.png' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'logo.png' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'notes.txt' })).not.toBeInTheDocument()
  expect(screen.getByRole('cell', { name: '/Marketing' })).toBeInTheDocument()

  fireEvent.click(screen.getByRole('button', { name: 'Clear search' }))

  expect(await screen.findByRole('button', { name: 'notes.txt' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'logo-old.png' })).not.toBeInTheDocument()
  expect(screen.getByLabelText('Search all files')).toHaveValue('')
})

test('returns to the folder that was open before searching', async () => {
  acceptSearches()
  render(<FolderBrowser />)
  fireEvent.click(await screen.findByRole('button', { name: 'Marketing' }))

  search('nothing')
  expect(await screen.findByText('No files match')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Clear search' }))

  expect(await screen.findByRole('button', { name: '2026' })).toBeInTheDocument()
})

test('keeps a found file open after moving it', async () => {
  files = { '/': ['old.png'] }
  acceptMoves()
  acceptSearches()
  render(<FolderBrowser />)
  search('old')
  fireEvent.click(await screen.findByRole('button', { name: 'old.png' }))

  type('In folder', '/Marketing')
  fireEvent.click(screen.getByRole('button', { name: 'Rename or move file' }))

  expect(await screen.findByRole('cell', { name: '/Marketing' })).toBeInTheDocument()
  expect(screen.getByRole('form', { name: 'Details of old.png' })).toBeInTheDocument()
})

test('says when the search fails', async () => {
  server.use(http.get('*/api/assets/search', () => new HttpResponse(null, { status: 500 })))
  render(<FolderBrowser />)

  search('logo')

  expect(await screen.findByRole('alert')).toHaveTextContent('Cannot load files')
})

/** Accepts uploads under their own names, except the names listed, which are already taken. */
// Uploads from jsdom all arrive named "blob", so each test file holds its name as its content.
function acceptNamedUploads(...taken: string[]) {
  server.use(
    http.post('*/api/assets', async ({ request }) => {
      const form = await request.text()
      const folder = /name="folder"\r\n\r\n(.*)\r\n/.exec(form)![1]
      const name = /Content-Type: image\/png\r\n\r\n(.*)\r\n/.exec(form)![1]
      if (taken.includes(name)) {
        return HttpResponse.json({ detail: 'A file with that name already exists' }, { status: 409 })
      }
      uploadedTo.push(folder)
      files[folder] = [...(files[folder] ?? []), name]
      return HttpResponse.json({ name }, { status: 201 })
    }),
  )
}

const pictures = (...names: string[]) => names.map((name) => new File([name], name, { type: 'image/png' }))

test('uploads every chosen file, and says which ones failed and why', async () => {
  acceptNamedUploads('b.png')
  render(<FolderBrowser />)
  expect(screen.getByLabelText('File')).toHaveAttribute('multiple')

  fireEvent.change(screen.getByLabelText('File'), { target: { files: pictures('a.png', 'b.png', 'c.png') } })
  fireEvent.click(uploadButton())

  expect(await screen.findByText('Uploaded c.png')).toBeInTheDocument()
  expect(screen.getByText('Uploaded a.png')).toBeInTheDocument()
  expect(screen.getByRole('alert')).toHaveTextContent('b.png: A file with that name already exists')
  expect(await screen.findByRole('cell', { name: 'c.png' })).toBeInTheDocument()
})

test('uploads only the failed files when trying again', async () => {
  acceptNamedUploads('b.png')
  render(<FolderBrowser />)
  fireEvent.change(screen.getByLabelText('File'), { target: { files: pictures('a.png', 'b.png') } })
  fireEvent.click(uploadButton())
  await screen.findByRole('alert')
  acceptNamedUploads()
  uploadedTo = []

  fireEvent.click(await screen.findByRole('button', { name: 'Upload' }))

  expect(await screen.findByText('Uploaded b.png')).toBeInTheDocument()
  expect(uploadedTo).toEqual(['/'])
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

const dragged = (...names: string[]) => ({ dataTransfer: { types: ['Files'], files: pictures(...names) } })

test('uploads files dropped anywhere on the page into the open folder', async () => {
  acceptNamedUploads()
  render(<FolderBrowser />)
  fireEvent.click(await screen.findByRole('button', { name: 'Marketing' }))

  // Both are cancelled, or the browser would open the file instead of uploading it.
  expect(fireEvent.dragOver(document.body, dragged('a.png'))).toBe(false)
  expect(fireEvent.drop(document.body, dragged('a.png', 'b.png'))).toBe(false)

  expect(await screen.findByText('Uploaded b.png')).toBeInTheDocument()
  expect(uploadedTo).toEqual(['/Marketing', '/Marketing'])
})

test('leaves dragged text alone', () => {
  render(<FolderBrowser />)

  expect(fireEvent.drop(document.body, { dataTransfer: { types: ['text/plain'], files: [] } })).toBe(true)
})

test('ignores files dropped on search results, and keeps the page', async () => {
  acceptNamedUploads()
  acceptSearches()
  render(<FolderBrowser />)
  search('nothing')

  expect(fireEvent.drop(document.body, dragged('a.png'))).toBe(false)

  expect(await screen.findByText('No files match')).toBeInTheDocument()
  expect(uploadedTo).toEqual([])
})

test('reports a lost connection against the file', async () => {
  server.use(http.post('*/api/assets', () => HttpResponse.error()))
  render(<FolderBrowser />)

  fireEvent.drop(document.body, dragged('a.png'))

  expect(await screen.findByRole('alert')).toHaveTextContent('a.png: Could not upload the file')
})

test('keeps the results of an upload with the folder it went into', async () => {
  acceptNamedUploads('a.png')
  render(<FolderBrowser />)
  fireEvent.drop(document.body, dragged('a.png'))
  await screen.findByRole('alert')

  fireEvent.click(await screen.findByRole('button', { name: 'Marketing' }))
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()

  fireEvent.click(screen.getByRole('button', { name: 'All assets' }))
  expect(screen.getByRole('alert')).toHaveTextContent('a.png')
})
