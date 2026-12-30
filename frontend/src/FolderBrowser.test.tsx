import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'
import { afterAll, afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest'
import FolderBrowser from './FolderBrowser.tsx'
import { answer, openMove, openNewFolder, openReplace, openSettings, openTab, question } from './test-steps.ts'

type Folder = { name: string; path: string; protectedBy?: string; may?: string[] }
let folders: Record<string, Folder[]>
let uploadedTo: string[]
let files: Record<string, string[]>

const server = setupServer(
  http.get('*/api/folders/protection', () => HttpResponse.json({ protectedBy: null })),
  http.get('*/api/folders/attachments', () => HttpResponse.json([])),
  http.get('*/api/assets/attachments/applying', () => HttpResponse.json([])),
  http.get('*/api/folders', ({ request }) => {
    const parent = new URL(request.url).searchParams.get('parent')!
    const found = folders[parent] ?? []
    return HttpResponse.json(found.map((folder) => ({ ...folder, hasFolders: !!folders[folder.path]?.length })))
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
    // As the server does: the files of this folder only, unless asked for those in every folder.
    const found = Object.entries(files)
      .filter(([parent]) => parent === folder || (folder === '/' && params.get('recursive') === 'true'))
      .flatMap(([parent, names]) =>
        names.map((name) => ({ name, path: `${parent === '/' ? '' : parent}/${name}` })),
      )
    const items = found.slice(offset, offset + limit).map((file) => ({
      ...file,
      mimeType: 'image/png',
      size: 2048,
      thumbnail: 'none',
      title: '',
      description: '',
      tags: [],
      attachments: [],
      foundIn: [],
    }))
    return HttpResponse.json({ items, total: found.length, offset, limit })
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
  vi.useRealTimers()
  server.resetHandlers()
  vi.restoreAllMocks()
})
afterAll(() => server.close())

function createFolder(name: string) {
  openNewFolder()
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

test('has a button for each folder on the way, and a title for the open one', async () => {
  render(<FolderBrowser />)
  const path = within(screen.getByRole('navigation', { name: 'Breadcrumb' }))
  const buttons = () => path.queryAllByRole('button').map((button) => button.textContent)
  // Nowhere to go from the top.
  expect(buttons()).toEqual([])
  expect(path.getByText('All assets')).toHaveAttribute('aria-current', 'page')

  fireEvent.click(await screen.findByRole('button', { name: 'Marketing' }))
  fireEvent.click(await screen.findByRole('button', { name: '2026' }))

  expect(buttons()).toEqual(['All assets', 'Marketing'])
  expect(path.getByText('2026')).toHaveAttribute('aria-current', 'page')

  // The button that was pressed is gone, so what took its place gets the focus.
  fireEvent.click(path.getByRole('button', { name: 'Marketing' }))
  expect(path.getByText('Marketing')).toHaveFocus()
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

const list = () => within(screen.getByRole('region', { name: 'Folder list' }))
const arrow = (name: string) => list().findByRole('button', { name: `Folders in ${name}` })
const shown = () =>
  [...screen.getByRole('region', { name: 'Folder list' }).querySelectorAll('.folder-name')].map((name) => name.textContent)

test('shows the folders in a folder without opening it, and hides them again', async () => {
  folders['/Marketing/2026'] = [{ name: 'Spring', path: '/Marketing/2026/Spring' }]
  render(<FolderBrowser />)
  expect(await arrow('Marketing')).toHaveAttribute('aria-expanded', 'false')

  fireEvent.click(await arrow('Marketing'))
  fireEvent.click(await arrow('2026'))

  expect(await list().findByRole('button', { name: 'Spring' })).toBeInTheDocument()
  expect(shown()).toEqual(['Marketing', '2026', 'Spring'])
  expect(await arrow('Marketing')).toHaveAttribute('aria-expanded', 'true')
  // Nothing in it, so nothing to show.
  expect(list().queryByRole('button', { name: 'Folders in Spring' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Marketing', current: 'page' })).not.toBeInTheDocument()

  fireEvent.click(await arrow('Marketing'))
  expect(shown()).toEqual(['Marketing'])
  // As it was left.
  fireEvent.click(await arrow('Marketing'))
  expect(await list().findByRole('button', { name: 'Spring' })).toBeInTheDocument()
})

test('keeps the whole tree when a folder is opened, and marks that one', async () => {
  folders['/'].push({ name: 'Sales', path: '/Sales' })
  render(<FolderBrowser />)

  fireEvent.click(await list().findByRole('button', { name: 'Marketing' }))
  fireEvent.click(await list().findByRole('button', { name: '2026' }))

  expect(await list().findByRole('button', { current: 'page' })).toHaveTextContent('2026')
  expect(shown()).toEqual(['Marketing', '2026', 'Sales'])
})

test('says which folder a new one goes into', async () => {
  render(<FolderBrowser />)
  openNewFolder()
  expect(screen.getByText('It goes into All assets')).toBeInTheDocument()

  fireEvent.click(await list().findByRole('button', { name: 'Marketing' }))
  createFolder('2027')

  expect(screen.getByText('It goes into /Marketing')).toBeInTheDocument()
  expect(await list().findByRole('button', { name: '2027' })).toBeInTheDocument()
})

test('shows a new folder also when the folder it goes into was folded', async () => {
  render(<FolderBrowser />)
  fireEvent.click(await list().findByRole('button', { name: 'Marketing' }))
  await list().findByRole('button', { name: '2026' })
  fireEvent.click(await arrow('Marketing'))
  expect(shown()).toEqual(['Marketing'])

  createFolder('2027')

  expect(await list().findByRole('button', { name: '2027' })).toBeInTheDocument()
})

test('ticks the folders in a ticked folder too, and half ticks one with something ticked in it', async () => {
  render(<FolderBrowser />)
  fireEvent.click(await arrow('Marketing'))

  await tick('Select folder 2026')
  expect(checkbox('Select folder Marketing')).toBePartiallyChecked()
  expect(checkbox('Select all folders')).toBePartiallyChecked()

  await tick('Select folder Marketing')
  expect(checkbox('Select folder 2026')).toBeChecked()
  expect(checkbox('Select folder 2026')).toBeDisabled()
  // One, as the other goes with it.
  expect(screen.getByText('1 selected')).toBeInTheDocument()

  await tick('Select folder Marketing')
  expect(checkbox('Select folder 2026')).not.toBeChecked()
  expect(checkbox('Select folder 2026')).toBeEnabled()
})

test('opens the folder above when the open one is deleted by its tick', async () => {
  folders['/Marketing/2026'] = [{ name: 'Spring', path: '/Marketing/2026/Spring' }]
  server.use(
    http.delete('*/api/folders', () => {
      folders['/Marketing'] = []
      return HttpResponse.json({ id: '1' })
    }),
  )
  render(<FolderBrowser />)
  fireEvent.click(await list().findByRole('button', { name: 'Marketing' }))
  fireEvent.click(await list().findByRole('button', { name: '2026' }))
  fireEvent.click(await list().findByRole('button', { name: 'Spring' }))
  await tick('Select folder 2026')

  deleteSelected()
  answer('Move to trash')

  expect(await list().findByRole('button', { name: 'Marketing', current: 'page' })).toBeInTheDocument()
  await waitFor(() => expect(shown()).toEqual(['Marketing']))
})

function chooseFile() {
  const file = new File(['png'], 'logo.png', { type: 'image/png' })
  fireEvent.change(screen.getByLabelText('File'), { target: { files: [file] } })
}

const uploadButton = () => screen.getByRole('button', { name: 'Upload' })

test('uploads the chosen file into the open folder', async () => {
  render(<FolderBrowser />)
  fireEvent.click(await screen.findByRole('button', { name: 'Marketing' }))

  chooseFile()

  expect(await screen.findByText('Uploaded logo.png')).toBeInTheDocument()
  expect(uploadedTo).toEqual(['/Marketing'])
})

test('has one button for uploading, which opens the file picker', async () => {
  render(<FolderBrowser />)
  const box = screen.getByLabelText('File')
  const opened = vi.fn()
  box.addEventListener('click', opened)
  // The box of the browser says nothing about uploading, so it is not shown.
  expect(box).not.toBeVisible()

  fireEvent.click(uploadButton())

  expect(opened).toHaveBeenCalledOnce()
})

test('shows that an upload is in progress', async () => {
  server.use(http.post('*/api/assets', () => new Promise<never>(() => {})))
  render(<FolderBrowser />)

  chooseFile()

  expect(await screen.findByRole('progressbar', { name: 'Upload progress' })).toBeInTheDocument()
  expect(screen.getByText('0 of 1 file done')).toBeInTheDocument()
})

test('shows why a file could not be uploaded', async () => {
  server.use(
    http.post('*/api/assets', () =>
      HttpResponse.json({ detail: 'A file with that name already exists' }, { status: 409 }),
    ),
  )
  render(<FolderBrowser />)

  chooseFile()

  expect(await screen.findByRole('alert')).toHaveTextContent('A file with that name already exists')
  expect(uploadButton()).toBeEnabled()
})

const numbered = (count: number) =>
  Array.from({ length: count }, (_, index) => `photo-${String(index + 1).padStart(2, '0')}.png`)

test('lists the files of the open folder with their type and size', async () => {
  files = { '/Marketing': ['brief.png'] }
  render(<FolderBrowser />)

  fireEvent.click(await screen.findByRole('button', { name: 'Marketing' }))

  expect(await screen.findByRole('row', { name: 'Select brief.png image/png 2 KB' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Next page' })).not.toBeInTheDocument()
})

test('pages through the files and starts at the first page in another folder', async () => {
  files = { '/Marketing': numbered(21) }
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
  attachments: [],
  foundIn: [],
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

function removeFile(path: string) {
  for (const [folder, names] of Object.entries(files)) {
    files[folder] = names.filter((name) => `${folder === '/' ? '' : folder}/${name}` !== path)
  }
}

function acceptDeletes() {
  const deleted: string[] = []
  server.use(
    http.delete('*/api/assets', ({ request }) => {
      const path = new URL(request.url).searchParams.get('path')!
      deleted.push(path)
      removeFile(path)
      return HttpResponse.json({ id: path.replaceAll('/', '~') })
    }),
    http.delete('*/api/folders', ({ request }) => {
      const params = new URL(request.url).searchParams
      deleted.push(`${params.get('path')} recursive=${params.get('recursive')}`)
      folders['/'] = []
      for (const folder of Object.keys(files)) {
        if (folder === params.get('path')) delete files[folder]
      }
      return HttpResponse.json({ id: params.get('path')!.replaceAll('/', '~') })
    }),
  )
  return deleted
}

test('deletes a file after asking', async () => {
  files = { '/': ['old.png'] }
  const deleted = acceptDeletes()
  render(<FolderBrowser />)
  fireEvent.click(await screen.findByRole('button', { name: 'old.png' }))

  fireEvent.click(screen.getByRole('button', { name: 'Delete file' }))
  expect(question()).toEqual(['Move "old.png" to the trash?'])
  // A press of Enter too many does no harm.
  expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus()
  expect(deleted).toEqual([])
  answer('Move to trash')

  expect(await screen.findByText('No files yet')).toBeInTheDocument()
  expect(deleted).toEqual(['/old.png'])
})

test('goes back a page after deleting the only file on the last one', async () => {
  files = { '/': numbered(21) }
  acceptDeletes()
  render(<FolderBrowser />)
  fireEvent.click(await screen.findByRole('button', { name: 'Next page' }))
  fireEvent.click(await screen.findByRole('button', { name: 'photo-21.png' }))

  fireEvent.click(screen.getByRole('button', { name: 'Delete file' }))
  answer('Move to trash')

  expect(await screen.findByRole('button', { name: 'photo-20.png' })).toBeInTheDocument()
})

test('deletes the open folder after asking, and goes to its parent', async () => {
  const deleted = acceptDeletes()
  render(<FolderBrowser />)
  await screen.findByRole('button', { name: 'Marketing' })
  expect(screen.queryByRole('button', { name: 'Delete folder', hidden: true })).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Marketing' }))

  await openSettings()
  fireEvent.click(await screen.findByRole('button', { name: 'Delete folder' }))
  expect(question()).toEqual(['Move the folder "Marketing" and everything in it to the trash?'])
  answer('Move to trash')

  expect(await screen.findByText('No folders yet')).toBeInTheDocument()
  expect(deleted).toEqual(['/Marketing recursive=true'])
})

test('deletes nothing when the answer is no', async () => {
  files = { '/': ['keep.png'] }
  const deleted = acceptDeletes()
  render(<FolderBrowser />)
  fireEvent.click(await screen.findByRole('button', { name: 'keep.png' }))
  fireEvent.click(screen.getByRole('button', { name: 'Delete file' }))
  answer('Cancel')
  fireEvent.click(screen.getByRole('button', { name: 'Marketing' }))
  await openSettings()
  fireEvent.click(await screen.findByRole('button', { name: 'Delete folder' }))
  answer('Cancel')

  expect(deleted).toEqual([])
})

test('shows when something could not be deleted', async () => {
  server.use(http.delete('*/api/folders', () => HttpResponse.error()))
  render(<FolderBrowser />)
  fireEvent.click(await screen.findByRole('button', { name: 'Marketing' }))

  await openSettings()
  fireEvent.click(await screen.findByRole('button', { name: 'Delete folder' }))
  answer('Move to trash')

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
      removeFile(path)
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
        attachments: [],
        foundIn: [],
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
  openMove()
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
  files = { '/Marketing': ['old.png'] }
  acceptMoves()
  render(<FolderBrowser />)
  fireEvent.click(await screen.findByRole('button', { name: 'Marketing' }))
  await screen.findByRole('button', { name: '2026' })
  fireEvent.click(await screen.findByRole('button', { name: 'old.png' }))

  openMove()
  type('In folder', '/')
  fireEvent.click(screen.getByRole('button', { name: 'Rename or move file' }))

  expect(await screen.findByText('No files yet')).toBeInTheDocument()
  expect(screen.getByText('Moved to /old.png')).toBeInTheDocument()
})

test('shows why a file could not be moved and keeps what was typed', async () => {
  files = { '/': ['old.png'] }
  server.use(
    http.post('*/api/assets/move', () =>
      HttpResponse.json({ detail: 'A file with that name already exists' }, { status: 409 }),
    ),
  )
  await openFile('old.png')

  openMove()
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
  await openSettings()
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
        attachments: [],
        foundIn: [],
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
  expect(screen.queryByRole('table', { name: 'Search results' })).not.toBeInTheDocument()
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

  openMove()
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

  expect(await screen.findByText('Uploaded c.png')).toBeInTheDocument()
  expect(screen.getByText('Uploaded a.png')).toBeInTheDocument()
  expect(screen.getByRole('alert')).toHaveTextContent('b.png: A file with that name already exists')
  expect(await screen.findByRole('cell', { name: 'c.png' })).toBeInTheDocument()
})

test('uploads only the failed files when trying again', async () => {
  acceptNamedUploads('b.png')
  render(<FolderBrowser />)
  fireEvent.change(screen.getByLabelText('File'), { target: { files: pictures('a.png', 'b.png') } })
  await screen.findByRole('alert')
  acceptNamedUploads()
  uploadedTo = []

  // Also after a look at another folder.
  fireEvent.click(screen.getByRole('button', { name: 'Marketing' }))
  expect(screen.queryByRole('button', { name: 'Try failed files again' })).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'All assets' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Try failed files again' }))

  expect(await screen.findByText('Uploaded b.png')).toBeInTheDocument()
  expect(uploadedTo).toEqual(['/'])
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Try failed files again' })).not.toBeInTheDocument()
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

const checkbox = (name: string) => screen.getByRole('checkbox', { name })
const tick = async (name: string) => fireEvent.click(await screen.findByRole('checkbox', { name }))

test('selects files and folders, says how many, and clears them', async () => {
  files = { '/': ['a.png', 'b.png'] }
  render(<FolderBrowser />)

  await tick('Select a.png')
  await tick('Select folder Marketing')

  expect(screen.getByText('2 selected')).toBeInTheDocument()
  expect(checkbox('Select a.png')).toBeChecked()
  expect(checkbox('Select b.png')).not.toBeChecked()

  fireEvent.click(checkbox('Select a.png'))
  expect(screen.getByText('1 selected')).toBeInTheDocument()

  fireEvent.click(screen.getByRole('button', { name: 'Clear selection' }))
  expect(checkbox('Select folder Marketing')).not.toBeChecked()
  expect(screen.queryByText(/selected/)).not.toBeInTheDocument()
})

test('selects every file on the page, and keeps them selected on another page', async () => {
  files = { '/': numbered(21) }
  render(<FolderBrowser />)

  await tick('Select all files on this page')
  expect(screen.getByText('20 selected')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Next page' }))
  await tick('Select photo-21.png')
  expect(screen.getByText('21 selected')).toBeInTheDocument()

  fireEvent.click(screen.getByRole('button', { name: 'Previous page' }))
  expect(await screen.findByRole('checkbox', { name: 'Select photo-01.png' })).toBeChecked()
  fireEvent.click(checkbox('Select photo-01.png'))
  expect(checkbox('Select all files on this page')).toBePartiallyChecked()
  fireEvent.click(checkbox('Select all files on this page'))
  fireEvent.click(checkbox('Select all files on this page'))
  expect(screen.getByText('1 selected')).toBeInTheDocument()
})

test('shows a folder icon beside the name of each folder', async () => {
  folders['/'].push({ name: 'Sales', path: '/Sales' })
  render(<FolderBrowser />)

  for (const name of ['Marketing', 'Sales']) {
    // Found by its name alone, so the icon adds nothing for screen readers.
    const folder = await screen.findByRole('button', { name })
    expect(folder.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
  }
})

test('selects every folder', async () => {
  folders['/'].push({ name: 'Sales', path: '/Sales' })
  render(<FolderBrowser />)

  await tick('Select all folders')

  expect(checkbox('Select folder Marketing')).toBeChecked()
  expect(checkbox('Select folder Sales')).toBeChecked()
})

test('drops the selection on opening another folder, and does not bring it back', async () => {
  files = { '/': ['a.png'] }
  render(<FolderBrowser />)
  await tick('Select a.png')

  fireEvent.click(screen.getByRole('button', { name: 'Marketing' }))
  await screen.findByRole('button', { name: '2026' })
  expect(screen.queryByText('1 selected')).not.toBeInTheDocument()

  fireEvent.click(screen.getByRole('button', { name: 'All assets' }))
  expect(await screen.findByRole('checkbox', { name: 'Select a.png' })).not.toBeChecked()
})

test('drops a file from the selection once it is deleted on its own', async () => {
  files = { '/': ['a.png', 'b.png'] }
  acceptDeletes()
  render(<FolderBrowser />)
  await tick('Select a.png')
  await tick('Select b.png')
  fireEvent.click(screen.getByRole('button', { name: 'a.png' }))

  fireEvent.click(screen.getByRole('button', { name: 'Delete file' }))
  answer('Move to trash')

  expect(await screen.findByText('1 selected')).toBeInTheDocument()
})

test('shows the files of every folder under All assets, and where each one is', async () => {
  files = { '/': ['top.png'], '/Marketing': ['uploaded.png'] }
  render(<FolderBrowser />)
  fireEvent.click(await screen.findByRole('button', { name: 'Marketing' }))
  expect(await screen.findByRole('button', { name: 'uploaded.png' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'top.png' })).not.toBeInTheDocument()

  fireEvent.click(screen.getByRole('button', { name: 'All assets' }))

  expect(await screen.findByRole('button', { name: 'top.png' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'uploaded.png' })).toBeInTheDocument()
  expect(screen.getByRole('cell', { name: '/Marketing' })).toBeInTheDocument()
})

const deleteSelected = () => fireEvent.click(screen.getByRole('button', { name: 'Delete selected' }))

test('deletes the selected files and folders after asking once', async () => {
  files = { '/': ['a.png', 'b.png', 'keep.png'] }
  const deleted = acceptDeletes()
  render(<FolderBrowser />)
  await tick('Select a.png')
  await tick('Select b.png')
  await tick('Select folder Marketing')

  deleteSelected()
  expect(question()).toEqual(['Move 1 folder with everything in it and 2 files to the trash?', '/Marketing', '/a.png', '/b.png'])
  answer('Move to trash')

  expect(await screen.findByText('No folders yet')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'keep.png' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'a.png' })).not.toBeInTheDocument()
  expect(screen.queryByText(/selected/)).not.toBeInTheDocument()
  expect(deleted).toEqual(['/Marketing recursive=true', '/a.png', '/b.png'])
})

test('keeps the selection when the answer is no', async () => {
  files = { '/': ['a.png'] }
  const deleted = acceptDeletes()
  render(<FolderBrowser />)
  await tick('Select a.png')

  deleteSelected()
  answer('Cancel')

  expect(deleted).toEqual([])
  expect(screen.getByText('1 selected')).toBeInTheDocument()
})

test('does not ask the server for a file that went with its folder', async () => {
  files = { '/Marketing': ['inside.png'] }
  const deleted = acceptDeletes()
  render(<FolderBrowser />)
  await tick('Select inside.png')
  await tick('Select folder Marketing')

  deleteSelected()
  answer('Move to trash')

  expect(await screen.findByText('No files yet')).toBeInTheDocument()
  expect(deleted).toEqual(['/Marketing recursive=true'])
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

test('says which items could not be deleted, keeps them selected and deletes the rest', async () => {
  files = { '/': ['a.png', 'b.png'] }
  acceptDeletes()
  server.use(
    http.delete('*/api/assets', ({ request }) => {
      if (new URL(request.url).searchParams.get('path') !== '/a.png') return undefined
      return HttpResponse.json({ detail: 'The file is locked' }, { status: 409 })
    }),
  )
  render(<FolderBrowser />)
  await tick('Select a.png')
  await tick('Select b.png')

  deleteSelected()
  answer('Move to trash')

  expect(await screen.findByRole('alert')).toHaveTextContent('/a.png: The file is locked')
  // The other file is still being deleted when the message appears.
  expect(await screen.findByText('1 selected')).toBeInTheDocument()
  await waitFor(() => expect(screen.queryByRole('button', { name: 'b.png' })).not.toBeInTheDocument())
  expect(checkbox('Select a.png')).toBeChecked()

  fireEvent.click(screen.getByRole('button', { name: 'Clear selection' }))
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

test('labels each main section with a heading', async () => {
  files = { '/': ['logo.png'] }
  acceptSearches()
  render(<FolderBrowser />)
  await screen.findByRole('button', { name: 'logo.png' })
  const headings = () => screen.getAllByRole('heading').map((heading) => heading.textContent)

  expect(headings()).toEqual(['Search', 'Folders', 'Location', 'Files'])

  search('logo')
  await screen.findByRole('table', { name: 'Search results' })
  expect(headings()).toEqual(['Search', 'Folders', 'Search results'])
})

/** Stands in for the trash, holding a file and a folder, and records what was asked. */
function acceptTrash() {
  let items = [
    { id: '1', kind: 'file', name: 'old.png', path: '/Marketing/old.png', deleted: '2026-12-28T10:00:00Z' },
    { id: '2', kind: 'folder', name: 'Sales', path: '/Sales', deleted: '2026-12-27T10:00:00Z' },
  ]
  const asked: string[] = []
  const take = (what: string, id: unknown) => {
    asked.push(`${what} ${id}`)
    items = items.filter((item) => item.id !== id)
    return new HttpResponse(null, { status: 204 })
  }
  server.use(
    http.get('*/api/trash', () => HttpResponse.json(items)),
    http.post('*/api/trash/:id/restore', ({ params }) => {
      take('restore', params.id)
      return HttpResponse.json({ path: '/Marketing/old.png', left: [] })
    }),
    http.delete('*/api/trash/:id', ({ params }) => take('delete', params.id)),
    http.delete('*/api/trash', () => {
      asked.push('empty')
      items = []
      return new HttpResponse(null, { status: 204 })
    }),
  )
  return asked
}

async function openTrash() {
  render(<FolderBrowser />)
  fireEvent.click(await screen.findByRole('button', { name: 'Trash' }))
}

test('shows what is in the trash and where it was, and goes back', async () => {
  acceptTrash()
  await openTrash()

  expect(await screen.findByRole('cell', { name: 'old.png' })).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'Trash' })).toBeInTheDocument()
  expect(screen.getByRole('cell', { name: '/Marketing' })).toBeInTheDocument()
  expect(screen.getByRole('cell', { name: 'Folder' })).toBeInTheDocument()
  expect(screen.getAllByRole('columnheader').map((header) => header.textContent)).toEqual([
    'Name',
    'Kind',
    'Was in',
    'Deleted',
    'Actions',
  ])
  // Short here, as the question before it says that it is forever.
  expect(screen.getByRole('button', { name: 'Delete old.png forever' }).textContent).toBe('Delete')

  fireEvent.click(screen.getByRole('button', { name: 'Back to files' }))
  expect(await screen.findByRole('button', { name: 'Marketing' })).toBeInTheDocument()
})

test('restores from the trash without asking', async () => {
  const asked = acceptTrash()
  await openTrash()

  fireEvent.click(await screen.findByRole('button', { name: 'Restore old.png' }))

  await waitFor(() => expect(screen.queryByRole('cell', { name: 'old.png' })).not.toBeInTheDocument())
  expect(asked).toEqual(['restore 1'])
  expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
})

test('says why something could not be restored', async () => {
  acceptTrash()
  server.use(
    http.post('*/api/trash/:id/restore', () =>
      HttpResponse.json({ detail: 'A file with that name already exists' }, { status: 409 }),
    ),
  )
  await openTrash()

  fireEvent.click(await screen.findByRole('button', { name: 'Restore old.png' }))

  expect(await screen.findByRole('alert')).toHaveTextContent('old.png: A file with that name already exists')
  expect(screen.getByRole('cell', { name: 'old.png' })).toBeInTheDocument()
})

test('deletes one item forever, or empties the trash, after asking', async () => {
  const asked = acceptTrash()
  await openTrash()

  fireEvent.click(await screen.findByRole('button', { name: 'Delete old.png forever' }))
  expect(question()).toEqual(['Delete "old.png" forever?', 'This cannot be undone.'])
  answer('Delete forever')
  await waitFor(() => expect(screen.queryByRole('cell', { name: 'old.png' })).not.toBeInTheDocument())
  fireEvent.click(screen.getByRole('button', { name: 'Empty trash' }))
  expect(question()).toEqual(['Delete everything in the trash forever?', 'This cannot be undone.'])
  answer('Empty trash')

  expect(await screen.findByText('The trash is empty')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Empty trash' })).not.toBeInTheDocument()
  expect(asked).toEqual(['delete 1', 'empty'])
})

test('shows what is in a deleted folder, and in the folders in it', async () => {
  acceptTrash()
  const inside: Record<string, object[]> = {
    '/Sales': [
      { name: '2025', kind: 'folder', path: '/Sales/2025', size: null, may: ['view'] },
      { name: 'offer.pdf', kind: 'file', path: '/Sales/offer.pdf', size: 2048, may: ['view'] },
    ],
    '/Sales/2025': [],
  }
  server.use(
    http.get('*/api/trash/2/contents', ({ request }) =>
      HttpResponse.json(inside[new URL(request.url).searchParams.get('path')!]),
    ),
  )
  await openTrash()
  const button = await screen.findByRole('button', { name: 'Contents of Sales' })
  expect(button).toHaveAttribute('aria-expanded', 'false')
  // A file has nothing in it.
  expect(screen.queryByRole('button', { name: 'Contents of old.png' })).not.toBeInTheDocument()

  fireEvent.click(button)

  const list = await screen.findByRole('list', { name: 'Contents of Sales' })
  expect(within(list).getAllByRole('listitem').map((item) => item.textContent)).toEqual(['2025', 'offer.pdf2 KB'])
  fireEvent.click(within(list).getByRole('button', { name: 'Contents of 2025' }))
  expect(await screen.findByText('This folder is empty')).toBeInTheDocument()

  fireEvent.click(button)
  expect(screen.queryByText('offer.pdf')).not.toBeInTheDocument()
})

test('restores one file out of a deleted folder, if that is allowed', async () => {
  acceptTrash()
  const may = ['view', 'edit']
  let inside = [
    { name: 'mine.pdf', kind: 'file', path: '/Sales/mine.pdf', size: 1, may },
    { name: 'theirs.pdf', kind: 'file', path: '/Sales/theirs.pdf', size: 1, may: ['view'] },
  ]
  const asked: (string | null)[] = []
  server.use(
    http.get('*/api/trash/2/contents', () => HttpResponse.json(inside)),
    http.post('*/api/trash/2/restore', ({ request }) => {
      asked.push(new URL(request.url).searchParams.get('path'))
      inside = inside.slice(1)
      return HttpResponse.json({ path: '/Sales/mine(1).pdf', left: [] })
    }),
  )
  await openTrash()
  fireEvent.click(await screen.findByRole('button', { name: 'Contents of Sales' }))

  fireEvent.click(await screen.findByRole('button', { name: 'Restore mine.pdf' }))

  expect(await screen.findByText('Restored as /Sales/mine(1).pdf, as its name was taken')).toBeInTheDocument()
  await waitFor(() => expect(screen.queryByText('mine.pdf')).not.toBeInTheDocument())
  expect(asked).toEqual(['/Sales/mine.pdf'])
  expect(screen.getByText('theirs.pdf')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Restore theirs.pdf' })).not.toBeInTheDocument()
  // The folder itself is still in the trash.
  expect(screen.getByRole('button', { name: 'Restore Sales' })).toBeInTheDocument()
})

test('says when it cannot show what is in a deleted folder', async () => {
  acceptTrash()
  server.use(http.get('*/api/trash/2/contents', () => HttpResponse.error()))
  await openTrash()

  fireEvent.click(await screen.findByRole('button', { name: 'Contents of Sales' }))

  expect(await screen.findByRole('alert')).toHaveTextContent('Cannot load what is in it')
})

test('shows when the trash cannot be loaded', async () => {
  server.use(http.get('*/api/trash', () => HttpResponse.error()))
  await openTrash()

  expect(await screen.findByRole('alert')).toHaveTextContent('Cannot load the trash')
})

test('says what stayed in the trash when a folder was merged', async () => {
  acceptTrash()
  server.use(
    http.post('*/api/trash/:id/restore', () => HttpResponse.json({ path: '/Sales', left: ['/Sales/a', '/Sales/b'] })),
  )
  await openTrash()

  fireEvent.click(await screen.findByRole('button', { name: 'Restore Sales' }))

  expect(
    await screen.findByText('Sales was restored, except for these, whose names are taken: /Sales/a, /Sales/b'),
  ).toBeInTheDocument()
})

test('says when a restored file got a number, as its name was taken', async () => {
  acceptTrash()
  server.use(
    http.post('*/api/trash/:id/restore', () =>
      HttpResponse.json({ path: '/Marketing/old(1).png', left: [] }),
    ),
  )
  await openTrash()

  fireEvent.click(await screen.findByRole('button', { name: 'Restore old.png' }))

  expect(await screen.findByText('Restored as /Marketing/old(1).png, as its name was taken')).toBeInTheDocument()
})

const detailsPanel = () => screen.queryByRole('complementary', { name: 'File details' })

test('opens a panel beside the files with the metadata of the selected one', async () => {
  files = { '/Marketing': ['a.png', 'b.png'] }
  render(<FolderBrowser />)
  await screen.findByRole('button', { name: 'a.png' })
  expect(detailsPanel()).not.toBeInTheDocument()

  fireEvent.click(screen.getByRole('button', { name: 'a.png' }))

  const panel = within(detailsPanel()!)
  expect(panel.getByRole('heading', { name: 'a.png' })).toBeInTheDocument()
  expect(panel.getAllByRole('definition').map((value) => value.textContent)).toEqual([
    '/Marketing',
    'image/png',
    '2 KB',
  ])
  expect(panel.getByLabelText('Title')).toBeInTheDocument()
  expect(screen.getByRole('region', { name: 'File list' })).not.toContainElement(detailsPanel())
  expect(screen.getByRole('button', { name: 'a.png' })).toHaveAttribute('aria-current', 'true')

  fireEvent.click(screen.getByRole('button', { name: 'b.png' }))
  expect(within(detailsPanel()!).getByRole('heading', { name: 'b.png' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'a.png' })).not.toHaveAttribute('aria-current')

  fireEvent.click(screen.getByRole('button', { name: 'Close' }))
  expect(detailsPanel()).not.toBeInTheDocument()
})

test('opens the panel from anywhere on the row but the checkbox', async () => {
  files = { '/': ['a.png'] }
  render(<FolderBrowser />)

  await tick('Select a.png')
  expect(detailsPanel()).not.toBeInTheDocument()

  fireEvent.click(screen.getByRole('cell', { name: 'image/png' }))
  expect(detailsPanel()).toBeInTheDocument()
})

type Entry = { isFile: boolean; isDirectory: boolean; name: string }

const fileEntry = (name: string) => ({
  isFile: true,
  isDirectory: false,
  name,
  file: (found: (file: File) => void) => found(pictures(name)[0]),
})

/** A dragged folder. As in a browser, what is in it comes in parts until there is no more. */
const folderEntry = (name: string, ...children: Entry[]) => ({
  isFile: false,
  isDirectory: true,
  name,
  createReader: () => {
    const left = [...children]
    return { readEntries: (found: (entries: Entry[]) => void) => found(left.splice(0, 2)) }
  },
})

const drop = (...entries: Entry[]) =>
  fireEvent.drop(document.body, {
    dataTransfer: {
      types: ['Files'],
      files: [],
      items: entries.map((entry) => ({ kind: 'file', webkitGetAsEntry: () => entry })),
    },
  })

test('uploads a dropped folder with its subfolders and files', async () => {
  acceptNamedUploads()
  render(<FolderBrowser />)
  fireEvent.click(await screen.findByRole('button', { name: 'Marketing' }))
  await screen.findByRole('button', { name: '2026' })

  drop(
    folderEntry(
      'Photos',
      fileEntry('a.png'),
      folderEntry('Team', fileEntry('b.png')),
      folderEntry('Empty'),
    ),
    fileEntry('loose.png'),
  )

  expect(await screen.findByText('Uploaded folder Photos with 2 files')).toBeInTheDocument()
  expect(screen.getByText('Uploaded loose.png')).toBeInTheDocument()
  expect(await screen.findByRole('button', { name: 'Photos' })).toBeInTheDocument()
  expect(folders['/Marketing/Photos'].map((folder) => folder.name)).toEqual(['Team', 'Empty'])
  expect(files).toEqual({
    '/Marketing': ['loose.png'],
    '/Marketing/Photos': ['a.png'],
    '/Marketing/Photos/Team': ['b.png'],
  })
})

test('adds to a dropped folder that is already there', async () => {
  acceptNamedUploads()
  render(<FolderBrowser />)
  await screen.findByRole('button', { name: 'Marketing' })

  drop(folderEntry('Marketing', fileEntry('a.png'), folderEntry('2026', fileEntry('b.png'))))

  expect(await screen.findByText('Uploaded folder Marketing with 2 files')).toBeInTheDocument()
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  expect(files).toEqual({ '/Marketing': ['a.png'], '/Marketing/2026': ['b.png'] })
})

test('says what in a dropped folder failed, and uploads the rest', async () => {
  acceptNamedUploads('bad.png')
  server.use(
    http.post('*/api/folders', async ({ request }) => {
      const { name } = (await request.clone().json()) as { name: string }
      if (name !== 'a:b') return undefined
      return HttpResponse.json({ detail: 'A folder name cannot contain :' }, { status: 400 })
    }),
  )
  const unreadable = { ...fileEntry('locked.png'), file: (_: unknown, failed: () => void) => failed() }
  render(<FolderBrowser />)

  drop(
    folderEntry(
      'Photos',
      fileEntry('bad.png'),
      unreadable,
      folderEntry('a:b', fileEntry('lost.png'), folderEntry('Deep')),
      fileEntry('good.png'),
    ),
  )

  expect(await screen.findByText('Uploaded folder Photos with 1 file')).toBeInTheDocument()
  expect(screen.getAllByRole('alert').map((alert) => alert.textContent)).toEqual([
    'Photos/locked.png: Could not read it',
    'Photos/a:b: A folder name cannot contain :. Nothing in it was uploaded',
    'Photos/bad.png: A file with that name already exists',
  ])
  expect(files).toEqual({ '/Photos': ['good.png'] })
})

test('queues drops, says how far it is, and finishes one before the next', async () => {
  acceptNamedUploads()
  const waiting: (() => void)[] = []
  const started: string[] = []
  server.use(
    http.post('*/api/assets', async ({ request }) => {
      started.push(/Content-Type: image\/png\r\n\r\n(.*)\r\n/.exec(await request.clone().text())![1])
      await new Promise<void>((go) => waiting.push(go))
      return undefined
    }),
  )
  render(<FolderBrowser />)

  drop(folderEntry('One', fileEntry('a.png'), fileEntry('b.png')))
  drop(folderEntry('Two', fileEntry('c.png')))

  expect(await screen.findByText('0 of 3 files done')).toBeInTheDocument()
  await waitFor(() => expect(started).toEqual(['a.png']))
  waiting.shift()!()
  expect(await screen.findByText('1 of 3 files done')).toBeInTheDocument()
  await waitFor(() => expect(started).toEqual(['a.png', 'b.png']))
  expect(folders['/'].map((folder) => folder.name)).toEqual(['Marketing', 'One'])
  waiting.shift()!()
  await waitFor(() => expect(started).toEqual(['a.png', 'b.png', 'c.png']))
  waiting.shift()!()

  expect(await screen.findByText('Uploaded folder Two with 1 file')).toBeInTheDocument()
  expect(screen.getByText('Uploaded folder One with 2 files')).toBeInTheDocument()
  expect(screen.queryByText(/of 3 files/)).not.toBeInTheDocument()
  expect(uploadButton()).toBeInTheDocument()
})

test('leaves out the hidden files that systems put in folders', async () => {
  acceptNamedUploads()
  render(<FolderBrowser />)

  drop(
    folderEntry(
      'Photos',
      ...['Thumbs.db', 'desktop.ini', '.DS_Store', '._a.png', 'a.png', '.env'].map(fileEntry),
      folderEntry('Team', fileEntry('thumbs.db')),
    ),
  )

  expect(await screen.findByText('Uploaded folder Photos with 2 files')).toBeInTheDocument()
  expect(files).toEqual({ '/Photos': ['a.png', '.env'] })
  expect(folders['/Photos'].map((folder) => folder.name)).toEqual(['Team'])
})

/** Tries to leave the page, and returns whether the browser would ask first. */
const asksBeforeLeaving = () => !window.dispatchEvent(new Event('beforeunload', { cancelable: true }))

test('warns before leaving the page only while files are being uploaded', async () => {
  let finish = () => {}
  acceptNamedUploads()
  server.use(
    http.post('*/api/assets', async () => {
      await new Promise<void>((go) => (finish = go))
      return undefined
    }),
  )
  render(<FolderBrowser />)
  expect(asksBeforeLeaving()).toBe(false)

  fireEvent.drop(document.body, dragged('a.png'))
  expect(await screen.findByText('0 of 1 file done')).toBeInTheDocument()
  expect(asksBeforeLeaving()).toBe(true)

  await waitFor(() => {
    finish()
    expect(screen.getByText('Uploaded a.png')).toBeInTheDocument()
  })
  await waitFor(() => expect(asksBeforeLeaving()).toBe(false))
})

/** Holds each upload until it is released, then lets the handler before this one answer it. */
function holdUploads() {
  const waiting: (() => void)[] = []
  server.use(
    http.post('*/api/assets', async () => {
      await new Promise<void>((go) => waiting.push(go))
      return undefined
    }),
  )
  return async () => {
    await waitFor(() => expect(waiting).not.toHaveLength(0))
    waiting.shift()!()
  }
}

test('uploads files that are picked while others are being uploaded after those', async () => {
  acceptNamedUploads()
  const release = holdUploads()
  render(<FolderBrowser />)
  const pick = (name: string) =>
    fireEvent.change(screen.getByLabelText('File'), { target: { files: pictures(name) } })
  pick('a.png')
  expect(await screen.findByText('0 of 1 file done')).toBeInTheDocument()

  pick('b.png')
  await release()

  expect(await screen.findByText('Uploaded a.png')).toBeInTheDocument()
  await release()
  expect(await screen.findByText('Uploaded b.png')).toBeInTheDocument()
  expect(files).toEqual({ '/': ['a.png', 'b.png'] })
})

test('finishes an upload in the folder it was started in after another is opened', async () => {
  acceptNamedUploads()
  const release = holdUploads()
  render(<FolderBrowser />)
  fireEvent.click(await screen.findByRole('button', { name: 'Marketing' }))
  fireEvent.drop(document.body, dragged('a.png'))
  expect(await screen.findByText('0 of 1 file done')).toBeInTheDocument()

  fireEvent.click(screen.getByRole('button', { name: 'All assets' }))
  expect(screen.getByText('0 of 1 file done')).toBeInTheDocument()
  await release()

  await waitFor(() => expect(screen.queryByText('0 of 1 file done')).not.toBeInTheDocument())
  expect(files).toEqual({ '/Marketing': ['a.png'] })
  expect(screen.queryByText('Uploaded a.png')).not.toBeInTheDocument()
  fireEvent.click(await screen.findByRole('button', { name: 'Marketing' }))
  expect(await screen.findByText('Uploaded a.png')).toBeInTheDocument()
})

test('keeps unsaved details when the file is renamed', async () => {
  files = { '/': ['old.png'] }
  acceptMoves()
  await openFile('old.png')
  type('Title', 'New title')
  type('Description', 'New description')
  type('Tags', 'one, two')

  openMove()
  type('File name', 'new.png')
  fireEvent.click(screen.getByRole('button', { name: 'Rename or move file' }))

  expect(await screen.findByRole('form', { name: 'Details of new.png' })).toBeInTheDocument()
  expect(screen.getByLabelText('Title')).toHaveValue('New title')
  expect(screen.getByLabelText('Description')).toHaveValue('New description')
  expect(screen.getByLabelText('Tags')).toHaveValue('one, two')
  openMove()
  expect(screen.getByLabelText('File name')).toHaveValue('new.png')
})

test('does not carry unsaved details over to another file', async () => {
  files = { '/': ['old.png', 'other.png'] }
  acceptMoves()
  await openFile('old.png')
  type('Title', 'New title')
  openMove()
  type('File name', 'new.png')
  fireEvent.click(screen.getByRole('button', { name: 'Rename or move file' }))
  await screen.findByRole('form', { name: 'Details of new.png' })

  fireEvent.click(screen.getByRole('button', { name: 'other.png' }))

  expect(screen.getByLabelText('Title')).toHaveValue('')
})

test('says where a file went when its new name puts it on another page', async () => {
  files = { '/': numbered(21) }
  acceptMoves()
  await openFile('photo-01.png')

  openMove()
  type('File name', 'z.png')
  fireEvent.click(screen.getByRole('button', { name: 'Rename or move file' }))

  expect(await screen.findByText('Moved to /z.png')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'z.png' })).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Next page' }))
  expect(await screen.findByRole('button', { name: 'z.png' })).toBeInTheDocument()
  expect(screen.queryByText('Moved to /z.png')).not.toBeInTheDocument()
})

test('does not say a renamed file moved when only the page is turned', async () => {
  files = { '/': numbered(21) }
  acceptMoves()
  render(<FolderBrowser />)
  fireEvent.click(await screen.findByRole('button', { name: 'Next page' }))
  fireEvent.click(await screen.findByRole('button', { name: 'photo-21.png' }))
  openMove()
  type('File name', 'z.png')
  fireEvent.click(screen.getByRole('button', { name: 'Rename or move file' }))
  await screen.findByRole('form', { name: 'Details of z.png' })

  fireEvent.click(screen.getByRole('button', { name: 'Previous page' }))

  expect(await screen.findByRole('button', { name: 'photo-01.png' })).toBeInTheDocument()
  expect(screen.queryByText(/Moved to/)).not.toBeInTheDocument()
})

test('keeps the list and what is being typed when a refresh fails, and tries again', async () => {
  const answers = ['pending', 'fail', 'ready']
  server.use(
    http.get('*/api/assets', () => {
      const answer = answers.length > 1 ? answers.shift()! : answers[0]
      if (answer === 'fail') return new HttpResponse(null, { status: 500 })
      return HttpResponse.json({ items: [asset(answer)], total: 1, offset: 0, limit: 20 })
    }),
  )
  await openDetails()
  type('Title', 'Half a ti')

  expect(await screen.findByRole('alert', {}, { timeout: 4000 })).toHaveTextContent('Cannot refresh the files')
  expect(screen.getByRole('button', { name: 'photo one.png' })).toBeInTheDocument()
  expect(screen.getByLabelText('Title')).toHaveValue('Half a ti')

  expect(await screen.findByRole('img', {}, { timeout: 4000 })).toBeInTheDocument()
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  expect(screen.getByLabelText('Title')).toHaveValue('Half a ti')
}, 10_000)

test('keeps what is being typed when a thumbnail becomes ready', async () => {
  listWithThumbnails('pending', 'ready')
  await openDetails()

  type('Title', 'Half a ti')

  expect(await screen.findByRole('img', {}, { timeout: 4000 })).toBeInTheDocument()
  expect(screen.getByLabelText('Title')).toHaveValue('Half a ti')
})

test('says when the connection is lost while saving details', async () => {
  editableFile()
  server.use(http.put('*/api/assets/metadata', () => HttpResponse.error()))
  await openDetails()

  fireEvent.click(screen.getByRole('button', { name: 'Save' }))

  expect(await screen.findByRole('alert')).toHaveTextContent('Could not save the details')
})

test('ignores a slow answer for a folder that is no longer open', async () => {
  files = { '/Marketing': ['slow.png'] }
  let asked = 0
  let answered = 0
  const slow = async ({ request }: { request: Request }) => {
    const params = new URL(request.url).searchParams
    if (params.get('folder') !== '/Marketing') return undefined
    asked += 1
    await new Promise((go) => setTimeout(go, 200))
    answered += 1
    return undefined
  }
  server.use(http.get('*/api/assets', slow))
  render(<FolderBrowser />)
  fireEvent.click(await screen.findByRole('button', { name: 'Marketing' }))
  await waitFor(() => expect(asked).toBe(1))

  fireEvent.click(screen.getByRole('button', { name: 'All assets' }))
  await waitFor(() => expect(answered).toBe(1))
  // Time for a late answer to reach the page, if anything were still waiting for it.
  await new Promise((go) => setTimeout(go, 50))

  // Only the list of every folder says where each file is.
  expect(screen.getByRole('columnheader', { name: 'Folder' })).toBeInTheDocument()
})

test('drops a file from the search results once an edit stops it matching', async () => {
  let stored = { ...asset('none'), tags: ['brand'] }
  server.use(
    http.get('*/api/assets/search', ({ request }) => {
      const items = stored.tags.includes(new URL(request.url).searchParams.get('q')!) ? [stored] : []
      return HttpResponse.json({ items, total: items.length, offset: 0, limit: 20 })
    }),
    http.put('*/api/assets/metadata', async ({ request }) => {
      stored = { ...stored, ...((await request.json()) as object) }
      return HttpResponse.json(stored)
    }),
  )
  render(<FolderBrowser />)
  search('brand')
  fireEvent.click(await screen.findByRole('button', { name: 'photo one.png' }))

  type('Tags', 'other')
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))

  expect(await screen.findByText('No files match')).toBeInTheDocument()
  expect(detailsPanel()).not.toBeInTheDocument()
})

test('pages through search results, and starts another search at the first page', async () => {
  files = { '/': [...numbered(21), ...numbered(21).map((name) => name.replace('photo', 'logo'))] }
  acceptSearches()
  render(<FolderBrowser />)
  search('photo')
  expect(await screen.findByText('1–20 of 21')).toBeInTheDocument()

  fireEvent.click(screen.getByRole('button', { name: 'Next page' }))
  expect(await screen.findByRole('button', { name: 'photo-21.png' })).toBeInTheDocument()
  expect(screen.getByText('21–21 of 21')).toBeInTheDocument()

  search('logo')
  expect(await screen.findByRole('button', { name: 'logo-01.png' })).toBeInTheDocument()
  expect(screen.getByText('1–20 of 21')).toBeInTheDocument()
})

test('names ten items in the question before a large delete, and counts the rest', async () => {
  folders['/'].push({ name: 'Sales', path: '/Sales' })
  files = { '/': numbered(10) }
  render(<FolderBrowser />)
  await tick('Select all files on this page')
  await tick('Select all folders')

  deleteSelected()

  const named = ['/Marketing', '/Sales', ...numbered(8).map((name) => `/${name}`)]
  expect(question()).toEqual([
    'Move 2 folders with everything in them and 10 files to the trash?',
    ...named,
    'and 2 more',
  ])
})

test('the form for a new folder is closed until it is asked for, and then ready to type in', async () => {
  render(<FolderBrowser />)
  await screen.findByRole('button', { name: 'Marketing' })
  expect(screen.queryByLabelText('New folder name')).not.toBeInTheDocument()

  const button = screen.getByRole('button', { name: 'New folder' })
  fireEvent.click(button)
  expect(button).toHaveAttribute('aria-expanded', 'true')
  expect(screen.getByLabelText('New folder name')).toHaveFocus()

  fireEvent.click(button)
  expect(button).toHaveAttribute('aria-expanded', 'false')
  expect(screen.queryByLabelText('New folder name')).not.toBeInTheDocument()
})

test('keeps what belongs to the folder behind one button, and what was typed there', async () => {
  render(<FolderBrowser />)
  fireEvent.click(await screen.findByRole('button', { name: 'Marketing' }))
  await screen.findByRole('button', { name: '2026' })
  expect(screen.queryByRole('region', { name: 'Folder settings' })).not.toBeInTheDocument()

  await openSettings()
  const settings = within(screen.getByRole('region', { name: 'Folder settings' }))
  for (const name of ['Rename or move folder', 'Delete folder']) {
    expect(settings.getByRole('button', { name })).toBeInTheDocument()
  }
  expect(await settings.findByRole('button', { name: /^Folder attachments/ })).toBeInTheDocument()
  expect(settings.getByRole('checkbox', { name: /^Protect folder/ })).toBeInTheDocument()
  type('Folder name', 'Brand')
  fireEvent.click(screen.getByRole('button', { name: 'Folder settings' }))
  expect(screen.queryByRole('region', { name: 'Folder settings' })).not.toBeInTheDocument()

  await openSettings()
  expect(screen.getByLabelText('Folder name')).toHaveValue('Brand')

  // Another folder starts with it closed.
  fireEvent.click(screen.getByRole('button', { name: '2026' }))
  expect(screen.queryByRole('region', { name: 'Folder settings' })).not.toBeInTheDocument()
})

test('the folders stay at the side of search results, and open from there', async () => {
  files = { '/Marketing': ['logo.png', 'other.png'] }
  acceptSearches()
  render(<FolderBrowser />)
  await screen.findByRole('button', { name: 'Marketing' })
  search('logo')
  await screen.findByRole('table', { name: 'Search results' })
  // What is ticked and uploaded belongs to the open folder, which is not shown now.
  expect(screen.queryByRole('checkbox', { name: 'Select folder Marketing' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Upload' })).not.toBeInTheDocument()

  fireEvent.click(screen.getByRole('button', { name: 'Marketing' }))

  expect(await screen.findByRole('button', { name: 'other.png' })).toBeInTheDocument()
  expect(screen.getByLabelText('Search all files')).toHaveValue('')
})

test('the trash is at the side too, and folders and search lead out of it', async () => {
  files = { '/Marketing': ['logo.png'] }
  acceptTrash()
  acceptSearches()
  await openTrash()
  const trash = () => screen.getByRole('button', { name: 'Trash' })
  expect(await screen.findByRole('table', { name: 'Trash' })).toBeInTheDocument()
  expect(trash()).toHaveAttribute('aria-current', 'page')

  fireEvent.click(screen.getByRole('button', { name: 'Marketing' }))
  expect(await screen.findByRole('button', { name: '2026' })).toBeInTheDocument()
  expect(trash()).not.toHaveAttribute('aria-current')

  fireEvent.click(trash())
  search('logo')
  expect(await screen.findByRole('table', { name: 'Search results' })).toBeInTheDocument()

  fireEvent.click(trash())
  expect(await screen.findByRole('table', { name: 'Trash' })).toBeInTheDocument()
  expect(screen.getByLabelText('Search all files')).toHaveValue('')
})

test('a restored folder appears at the side at once', async () => {
  acceptTrash()
  await openTrash()
  folders['/'].push({ name: 'Sales', path: '/Sales' })

  fireEvent.click(await screen.findByRole('button', { name: 'Restore Sales' }))

  expect(await screen.findByRole('button', { name: 'Sales' })).toBeInTheDocument()
})

test('the settings that opened for the attachments are closed on the next visit', async () => {
  acceptSearches()
  server.use(
    http.get('*/api/assets/search', () =>
      HttpResponse.json({ items: [], total: 0, offset: 0, limit: 20, folders: [{ name: 'Marketing', path: '/Marketing', foundIn: ['a.md'] }] }),
    ),
  )
  render(<FolderBrowser />)
  search('rules')
  fireEvent.click(await screen.findByRole('button', { name: '/Marketing' }))
  expect(screen.getByRole('region', { name: 'Folder settings' })).toBeInTheDocument()

  fireEvent.click(screen.getByRole('button', { name: 'All assets' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Marketing' }))

  expect(screen.queryByRole('region', { name: 'Folder settings' })).not.toBeInTheDocument()
})

test('shows the details in tabs, and keeps what was typed in each', async () => {
  files = { '/': ['a.png'] }
  await openFile('a.png')
  expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual(['Info', 'Attachments', 'Access'])
  expect(screen.getByRole('tab', { name: 'Info' })).toHaveAttribute('aria-selected', 'true')
  expect(screen.queryByRole('button', { name: 'Add attachment' })).not.toBeInTheDocument()
  type('Title', 'Half a ti')

  openTab('Attachments')
  expect(screen.queryByRole('textbox', { name: 'Title' })).not.toBeInTheDocument()
  // These are for the whole file, whichever tab is open.
  expect(screen.getByRole('link', { name: 'Download' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Delete file' })).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Add attachment' }))
  type('Attachment name', 'half.md')

  openTab('Access')
  expect(screen.getByRole('checkbox', { name: 'Protect file' })).toBeInTheDocument()
  openTab('Info')
  expect(screen.getByRole('textbox', { name: 'Title' })).toHaveValue('Half a ti')
  openTab('Attachments')
  expect(screen.getByRole('textbox', { name: 'Attachment name' })).toHaveValue('half.md')
})

const dialog = () => screen.queryByRole('dialog')

test('closes a dialog without doing anything, and starts again the next time', async () => {
  files = { '/': ['old.png'] }
  const moved = acceptMoves()
  await openFile('old.png')
  openMove()
  expect(screen.getByRole('dialog', { name: 'Rename or move file' })).toBeInTheDocument()
  expect(screen.getByLabelText('File name')).toHaveFocus()
  type('File name', 'new.png')

  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  await waitFor(() => expect(dialog()).not.toBeInTheDocument())

  openMove()
  expect(screen.getByLabelText('File name')).toHaveValue('old.png')
  fireEvent.keyDown(screen.getByLabelText('File name'), { key: 'Escape' })
  await waitFor(() => expect(dialog()).not.toBeInTheDocument())
  expect(moved).toEqual([])
})

test('a dialog stays open while it is sending, so that a failure is seen', async () => {
  files = { '/': ['old.png'] }
  let answer = () => {}
  server.use(
    http.post('*/api/assets/move', async () => {
      await new Promise<void>((resolve) => (answer = resolve))
      return HttpResponse.json({ detail: 'That name is taken' }, { status: 409 })
    }),
  )
  await openFile('old.png')
  openMove()
  fireEvent.click(screen.getByRole('button', { name: 'Rename or move file' }))

  expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled()
  fireEvent.keyDown(screen.getByLabelText('File name'), { key: 'Escape' })
  expect(dialog()).toBeInTheDocument()

  await waitFor(() => {
    answer()
    expect(screen.getByRole('alert')).toHaveTextContent('That name is taken')
  })
  expect(screen.getByRole('button', { name: 'Cancel' })).toBeEnabled()
})

test('files dropped while a dialog is open are not uploaded behind it', async () => {
  files = { '/': ['old.png'] }
  await openFile('old.png')
  openReplace()

  // Not cancelled, so the browser puts the file in the box.
  const onBox = fireEvent.drop(screen.getByLabelText('New contents'), { dataTransfer: { types: ['Files'], files: [], items: [] } })
  expect(onBox).toBe(true)
  // Cancelled, as the browser would otherwise leave the page to show the file.
  expect(drop(fileEntry('b.png'))).toBe(false)

  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  await waitFor(() => expect(dialog()).not.toBeInTheDocument())
  expect(uploadedTo).toEqual([])
  expect(screen.queryByText(/Uploading|Uploaded/)).not.toBeInTheDocument()
})

test('a dialog closes when the session ends, as it would cover the form to sign in', async () => {
  files = { '/': ['old.png'] }
  server.use(http.post('*/api/assets/move', () => HttpResponse.json({ detail: 'Sign in first' }, { status: 401 })))
  await openFile('old.png')
  type('Title', 'Half a ti')
  openMove()

  fireEvent.click(screen.getByRole('button', { name: 'Rename or move file' }))

  await waitFor(() => expect(dialog()).not.toBeInTheDocument())
  expect(screen.getByLabelText('Title')).toHaveValue('Half a ti')
})

/** Answers a restore as the server does, and says what was asked for. */
function acceptUndo(answers: Record<string, { path?: string; left?: string[]; refusal?: string }> = {}) {
  const asked: string[] = []
  server.use(
    http.post('*/api/trash/:id/restore', ({ params }) => {
      const path = decodeURIComponent(String(params.id)).replaceAll('~', '/')
      asked.push(path)
      const { refusal, path: now = path, left = [] } = answers[path] ?? {}
      if (refusal) return HttpResponse.json({ detail: refusal }, { status: 409 })
      const folder = now.slice(0, now.lastIndexOf('/')) || '/'
      files[folder] = [...(files[folder] ?? []), now.slice(now.lastIndexOf('/') + 1)]
      return HttpResponse.json({ path: now, left })
    }),
  )
  return asked
}
const message = () => screen.queryByRole('group', { name: 'Message' })
const undo = () => fireEvent.click(screen.getByRole('button', { name: 'Undo' }))

async function deleteFile(name: string) {
  fireEvent.click(await screen.findByRole('button', { name }))
  fireEvent.click(screen.getByRole('button', { name: 'Delete file' }))
  answer('Move to trash')
  await waitFor(() => expect(screen.queryByRole('button', { name })).not.toBeInTheDocument())
}

test('says what went to the trash, and puts it back', async () => {
  files = { '/': ['a.png'] }
  acceptDeletes()
  const asked = acceptUndo()
  render(<FolderBrowser />)
  expect(message()).not.toBeInTheDocument()
  await deleteFile('a.png')
  expect(message()).toHaveTextContent('Moved "a.png" to the trash')
  // The button that had the focus is gone, so this is where the keyboard goes on.
  expect(message()).toHaveFocus()

  undo()

  expect(await screen.findByRole('button', { name: 'a.png' })).toBeInTheDocument()
  expect(message()).toHaveTextContent('Restored /a.png')
  expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument()
  expect(asked).toEqual(['/a.png'])
  fireEvent.click(screen.getByRole('button', { name: 'Dismiss message' }))
  expect(message()).not.toBeInTheDocument()
})

const wait = (milliseconds: number) => act(() => vi.advanceTimersByTime(milliseconds))

/** Deletes a file with a clock that the test moves on. It also runs by itself, as waiting for the page needs that. */
async function deleteWithClock() {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  files = { '/': ['a.png', 'b.png'] }
  acceptDeletes()
  render(<FolderBrowser />)
  await deleteFile('a.png')
  expect(message()).toBeInTheDocument()
}

test('closes the message after five seconds', async () => {
  await deleteWithClock()

  wait(4000)
  expect(message()).toBeInTheDocument()
  wait(1000)
  expect(message()).not.toBeInTheDocument()
})

test('keeps the message while the mouse or the keyboard is on it', async () => {
  await deleteWithClock()

  fireEvent.pointerEnter(message()!)
  wait(20_000)
  expect(message()).toBeInTheDocument()
  fireEvent.pointerLeave(message()!)
  const button = screen.getByRole('button', { name: 'Undo' })
  act(() => button.focus())
  wait(20_000)
  expect(message()).toBeInTheDocument()

  act(() => button.blur())
  wait(4000)
  expect(message()).toBeInTheDocument()
  wait(1000)
  expect(message()).not.toBeInTheDocument()
})

test('closes the message on a click anywhere, which still does what it does', async () => {
  await deleteWithClock()

  fireEvent.click(screen.getByRole('button', { name: 'b.png' }))

  expect(message()).not.toBeInTheDocument()
  expect(await screen.findByRole('complementary', { name: 'File details' })).toBeInTheDocument()
})

test('keeps what went wrong with an undo until a click', async () => {
  await deleteWithClock()
  acceptUndo({ '/a.png': { refusal: 'The folder is protected' } })
  undo()
  // Not closed halfway either.
  expect(message()).toBeInTheDocument()
  await screen.findByText('Nothing was restored')
  // Its clock and its ear for clicks start just after it is shown.
  await act(async () => new Promise((go) => setTimeout(go, 50)))

  wait(20_000)
  expect(message()).toHaveTextContent('/a.png: The folder is protected')

  fireEvent.click(document.body)
  expect(message()).not.toBeInTheDocument()
})

test('undoes deleting a folder', async () => {
  acceptDeletes()
  const asked = acceptUndo()
  render(<FolderBrowser />)
  fireEvent.click(await screen.findByRole('button', { name: 'Marketing' }))
  await openSettings()
  fireEvent.click(await screen.findByRole('button', { name: 'Delete folder' }))
  answer('Move to trash')

  expect(await screen.findByText('Moved "Marketing" to the trash')).toBeInTheDocument()
  undo()
  expect(await screen.findByText('Restored /Marketing')).toBeInTheDocument()
  expect(asked).toEqual(['/Marketing'])
})

test('undoes a delete of several, says what changed, and tries again what failed', async () => {
  files = { '/': ['a.png', 'b.png', 'c.png', 'd.png'] }
  acceptDeletes()
  const answers: Parameters<typeof acceptUndo>[0] = {
    '/a.png': { path: '/a(1).png' },
    '/b.png': { refusal: 'The folder is protected' },
  }
  const asked = acceptUndo(answers)
  render(<FolderBrowser />)
  await tick('Select a.png')
  await tick('Select b.png')
  await tick('Select c.png')
  deleteSelected()
  answer('Move to trash')
  expect(await screen.findByText('Moved 3 items to the trash')).toBeInTheDocument()

  undo()

  expect(await screen.findByText('Restored 2 items')).toBeInTheDocument()
  expect(message()).toHaveTextContent('/a.png is now /a(1).png, as its name was taken')
  expect(within(message()!).getByRole('alert')).toHaveTextContent('/b.png: The folder is protected')

  delete answers['/b.png']
  undo()
  expect(await screen.findByText('Restored /b.png')).toBeInTheDocument()
  expect(asked).toEqual(['/a.png', '/b.png', '/c.png', '/b.png'])
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

test('says which folders stayed in the trash when a delete is undone', async () => {
  acceptDeletes()
  acceptUndo({ '/Marketing': { left: ['/Marketing/2026'] } })
  render(<FolderBrowser />)
  await tick('Select folder Marketing')
  deleteSelected()
  answer('Move to trash')
  await screen.findByText('Moved "Marketing" to the trash')

  undo()

  await waitFor(() =>
    expect(message()).toHaveTextContent('These stayed in the trash, as their names are taken: /Marketing/2026'),
  )
})

test('a question goes away when the session ends, and nothing is deleted', async () => {
  files = { '/': ['a.png'] }
  const deleted = acceptDeletes()
  await openFile('a.png')
  fireEvent.click(screen.getByRole('button', { name: 'Delete file' }))

  fireEvent(window, new Event('dam:session-ended'))

  await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
  expect(deleted).toEqual([])
})

/** What a drag carries, as the browser would keep it from start to drop. */
function newDrag() {
  const data: Record<string, string> = {}
  const dataTransfer = {
    get types() {
      return Object.keys(data)
    },
    setData: (type: string, value: string) => (data[type] = value),
    setDragImage: () => {},
    files: [],
  }
  return { dataTransfer }
}

/** Drags one thing over another and lets go. Returns whether it could be dropped there. */
function dragOnto(from: Element, to: Element) {
  const drag = newDrag()
  fireEvent.dragStart(from, drag)
  const accepted = !fireEvent.dragOver(to, drag)
  if (accepted) fireEvent.drop(to, drag)
  fireEvent.dragEnd(from, drag)
  return accepted
}

/** Moves in the mock, and says what was asked for. A path in refuse is refused. */
function acceptDrags(refuse: string[] = []) {
  const asked: string[] = []
  const answer = (kind: string) => async ({ request }: { request: Request }) => {
    const path = new URL(request.url).searchParams.get('path')!
    const { folder, name } = (await request.json()) as { folder: string; name: string }
    asked.push(`${kind} ${path} to ${folder} as ${name}`)
    if (refuse.includes(path)) return HttpResponse.json({ detail: 'It is protected' }, { status: 423 })
    const parent = path.slice(0, path.lastIndexOf('/')) || '/'
    const before = path.slice(path.lastIndexOf('/') + 1)
    const to = `${folder === '/' ? '' : folder}/${name}`
    if (kind === 'file') {
      files[parent] = files[parent].filter((each) => each !== before)
      files[folder] = [...(files[folder] ?? []), name]
    } else {
      folders[parent] = folders[parent].filter((each) => each.path !== path)
      folders[folder] = [...(folders[folder] ?? []), { name, path: to }]
      folders[to] = (folders[path] ?? []).map((each) => ({ ...each, path: `${to}/${each.name}` }))
    }
    return HttpResponse.json({ name, path: to, attachments: [], foundIn: [], tags: [] })
  }
  server.use(http.post('*/api/assets/move', answer('file')), http.post('*/api/folders/move', answer('folder')))
  return asked
}
const row = (name: string) => screen.getByRole('button', { name }).closest('tr, li')!
const inList = (name: string) => list().findByRole('button', { name })

test('moves a file that is dragged onto a folder, and moves it back', async () => {
  files = { '/': ['a.png', 'b.png'] }
  const asked = acceptDrags()
  render(<FolderBrowser />)
  await screen.findByRole('button', { name: 'a.png' })

  expect(dragOnto(row('a.png'), await inList('Marketing'))).toBe(true)

  expect(await screen.findByText('Moved "a.png" to /Marketing')).toBeInTheDocument()
  expect(files['/Marketing']).toEqual(['a.png'])
  undo()
  expect(await screen.findByText('Moved back /a.png')).toBeInTheDocument()
  expect(asked).toEqual(['file /a.png to /Marketing as a.png', 'file /Marketing/a.png to / as a.png'])
})

test('moves everything that is ticked when one of those is dragged, and says what failed', async () => {
  files = { '/': ['a.png', 'b.png', 'c.png'] }
  folders['/'].push({ name: 'Sales', path: '/Sales' })
  const asked = acceptDrags(['/b.png'])
  render(<FolderBrowser />)
  for (const name of ['Select a.png', 'Select b.png', 'Select folder Marketing']) await tick(name)

  dragOnto(row('a.png'), await inList('Sales'))

  expect(await screen.findByText('Moved 2 items to /Sales')).toBeInTheDocument()
  expect(within(message()!).getByRole('alert')).toHaveTextContent('/b.png: It is protected')
  expect(asked).toEqual([
    'folder /Marketing to /Sales as Marketing',
    'file /a.png to /Sales as a.png',
    'file /b.png to /Sales as b.png',
  ])
  // What failed is still ticked, to try again.
  expect(screen.getByText('1 selected')).toBeInTheDocument()
})

test('takes only the one that is dragged when it is not ticked', async () => {
  files = { '/': ['a.png', 'b.png'] }
  const asked = acceptDrags()
  render(<FolderBrowser />)
  await tick('Select a.png')

  dragOnto(row('b.png'), await inList('Marketing'))

  expect(await screen.findByText('Moved "b.png" to /Marketing')).toBeInTheDocument()
  expect(asked).toHaveLength(1)
  expect(checkbox('Select a.png')).toBeChecked()
})

test('keeps the open folder open when it is moved, also through the path to All assets', async () => {
  folders['/Marketing/2026'] = [{ name: 'Spring', path: '/Marketing/2026/Spring' }]
  const asked = acceptDrags()
  render(<FolderBrowser />)
  for (const name of ['Marketing', '2026', 'Spring']) fireEvent.click(await inList(name))
  await list().findByRole('button', { name: 'Spring', current: 'page' })
  const path = within(screen.getByRole('navigation', { name: 'Breadcrumb' }))

  expect(dragOnto(await inList('2026'), path.getByRole('button', { name: 'All assets' }))).toBe(true)

  expect(await screen.findByText('Moved "2026" to All assets')).toBeInTheDocument()
  expect(asked).toEqual(['folder /Marketing/2026 to / as 2026'])
  expect(path.queryByRole('button', { name: 'Marketing' })).not.toBeInTheDocument()
  expect(path.getByText('Spring')).toHaveAttribute('aria-current', 'page')
  expect(await list().findByRole('button', { name: 'Spring', current: 'page' })).toBeInTheDocument()
})

test('offers no place that cannot take what is dragged', async () => {
  files = { '/Marketing': ['a.png'] }
  folders['/'].push({ name: 'Locked', path: '/Locked', protectedBy: '/Locked' })
  folders['/'].push({ name: 'Readable', path: '/Readable', may: ['view'] })
  const asked = acceptDrags()
  render(<FolderBrowser />)
  fireEvent.click(await inList('Marketing'))
  await screen.findByRole('button', { name: 'a.png' })
  await inList('2026')

  // Where it is already, itself, and inside itself.
  expect(dragOnto(row('a.png'), await inList('Marketing'))).toBe(false)
  expect(dragOnto(await inList('Marketing'), await inList('Marketing'))).toBe(false)
  expect(dragOnto(await inList('Marketing'), await inList('2026'))).toBe(false)
  for (const name of ['Locked', 'Readable']) {
    expect(dragOnto(row('a.png'), await inList(name)), name).toBe(false)
    // It cannot be dragged itself either.
    expect((await inList(name)).closest('[draggable]'), name).toHaveAttribute('draggable', 'false')
  }
  // Nor does anything else that is dragged over it, such as text.
  expect(fireEvent.dragOver(await inList('2026'), newDrag())).toBe(true)
  expect(asked).toEqual([])
})

test('shows what is in a folder when something is held over it', async () => {
  files = { '/': ['a.png'] }
  render(<FolderBrowser />)
  await screen.findByRole('button', { name: 'a.png' })
  const drag = newDrag()

  fireEvent.dragStart(row('a.png'), drag)
  fireEvent.dragOver(await inList('Marketing'), drag)

  expect(await list().findByRole('button', { name: '2026' })).toBeInTheDocument()
})
