import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'
import { afterAll, afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest'
import FolderBrowser from './FolderBrowser.tsx'
import { openSettings, openTab } from './test-steps.ts'
import type { Permission } from './api.ts'

const everything: Permission[] = ['view', 'edit', 'attach', 'protect', 'delete']
const dana = { id: '2', name: 'Dana', role: 'user' }
let may: Permission[]
/** Dana's settings, by path. */
let settings: Record<string, Permission[]>

const file = () => ({
  name: 'a.txt',
  path: '/Brand/a.txt',
  mimeType: 'text/plain',
  size: 5,
  thumbnail: 'none',
  title: '',
  description: '',
  tags: [],
  modified: '2026-12-28T10:00:00Z',
  attachments: [{ name: 'rules.md', type: 'text/markdown', size: 4 }],
  foundIn: [],
  protectedBy: null,
  may,
})
const trashed = (id: string, allowed: Permission[]) => ({
  id, kind: 'file', name: `${id}.txt`, path: `/${id}.txt`, deleted: '2026-12-28T10:00:00Z', deletedBy: 'Olive', may: allowed,
})
const param = (request: Request, name: string) => new URL(request.url).searchParams.get(name)!
function setting(path: string) {
  const from = [path, path.slice(0, path.lastIndexOf('/')) || '/', '/'].find((each) => settings[each]) ?? null
  return { account: dana, may: from ? settings[from] : everything, from }
}

const server = setupServer(
  http.get('*/api/folders', ({ request }) =>
    HttpResponse.json(param(request, 'parent') === '/' ? [{ name: 'Brand', path: '/Brand', protectedBy: null, may }] : []),
  ),
  http.get('*/api/folders/protection', ({ request }) =>
    HttpResponse.json({ protectedBy: null, may: param(request, 'path') === '/' ? everything : may }),
  ),
  http.get('*/api/folders/attachments', ({ request }) =>
    may.includes('view') || param(request, 'path') === '/' ? HttpResponse.json([]) : new HttpResponse(null, { status: 403 }),
  ),
  http.get('*/api/assets/attachments/applying', () => HttpResponse.json([])),
  http.get('*/api/assets', ({ request }) => {
    const items = param(request, 'folder') === '/Brand' && may.includes('view') ? [file()] : []
    return HttpResponse.json({ items, total: items.length, offset: 0, limit: 20 })
  }),
  http.get('*/api/trash', () =>
    HttpResponse.json([trashed('all', everything), trashed('edited', ['view', 'edit']), trashed('seen', ['view'])]),
  ),
  http.get('*/api/permissions', ({ request }) => HttpResponse.json([setting(param(request, 'path'))])),
  http.put('*/api/permissions', async ({ request }) => {
    const path = param(request, 'path')
    settings[path] = ((await request.json()) as { may: Permission[] }).may
    return HttpResponse.json(setting(path))
  }),
  http.delete('*/api/permissions', ({ request }) => {
    delete settings[param(request, 'path')]
    return new HttpResponse(null, { status: 204 })
  }),
)
beforeAll(() => server.listen({ onUnhandledFrame: 'error' }))
beforeEach(() => {
  may = everything
  settings = {}
})
afterEach(() => {
  server.resetHandlers()
  vi.restoreAllMocks()
})
afterAll(() => server.close())

const button = (name: string) => screen.queryByRole('button', { name })
async function openBrand(owner = false) {
  render(<FolderBrowser owner={owner} />)
  fireEvent.click(await screen.findByRole('button', { name: 'Brand' }))
}
async function openFile(owner = false) {
  await openBrand(owner)
  fireEvent.click(await screen.findByRole('button', { name: 'a.txt' }))
  return within(screen.getByRole('complementary', { name: 'File details' }))
}

test('offers someone who may only view nothing to change', async () => {
  may = ['view']
  const details = await openFile()

  await waitFor(() => expect(button('New folder')).not.toBeInTheDocument())
  for (const name of ['Upload', 'Rename or move folder', 'Delete folder', 'Save', 'Rename or move file', 'Replace contents', 'Delete file', 'Add attachment']) {
    expect(screen.queryByRole('button', { name, hidden: true })).not.toBeInTheDocument()
  }
  expect(screen.queryByRole('checkbox', { name: /^Protect/, hidden: true })).not.toBeInTheDocument()
  expect(details.getByLabelText('Title')).toHaveAttribute('readonly')
  expect(details.getByRole('link', { name: 'Download' })).toBeInTheDocument()
  // Only owners manage permissions, so there is nothing to show about access.
  expect(details.getAllByRole('tab').map((tab) => tab.textContent)).toEqual(['Info', 'Attachments'])
  await openSettings()
  expect(button('Permissions')).not.toBeInTheDocument()
})

test('offers each thing by its own permission', async () => {
  may = ['view', 'attach']
  const details = await openFile()
  openTab('Attachments')
  expect(details.getByRole('button', { name: 'Add attachment' })).toBeInTheDocument()
  expect(details.queryByRole('button', { name: 'Delete file' })).not.toBeInTheDocument()
  expect(details.queryByRole('checkbox', { name: 'Protect file', hidden: true })).not.toBeInTheDocument()
})

test('offers editing without protecting', async () => {
  may = ['view', 'edit']
  const details = await openFile()
  expect(details.getByRole('button', { name: 'Delete file' })).toBeInTheDocument()
  expect(details.queryByRole('button', { name: 'Add attachment', hidden: true })).not.toBeInTheDocument()
  expect(details.queryByRole('checkbox', { name: 'Protect file', hidden: true })).not.toBeInTheDocument()
  expect(await screen.findByRole('button', { name: 'Upload' })).toBeInTheDocument()
})

test('a folder that is only on the way shows no attachments, and no error', async () => {
  may = []
  await openBrand()
  await waitFor(() => expect(button('New folder')).not.toBeInTheDocument())
  await waitFor(() => expect(screen.queryByRole('button', { name: /Folder attachments/, hidden: true })).not.toBeInTheDocument())
  // Then there is nothing behind the button either.
  expect(button('Folder settings')).not.toBeInTheDocument()
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

test('the trash offers what is allowed for each item', async () => {
  render(<FolderBrowser />)
  fireEvent.click(await screen.findByRole('button', { name: 'Trash' }))
  await screen.findByRole('table', { name: 'Trash' })
  expect(button('Restore all.txt')).toBeInTheDocument()
  expect(button('Delete all.txt forever')).toBeInTheDocument()
  expect(button('Restore edited.txt')).toBeInTheDocument()
  expect(button('Delete edited.txt forever')).not.toBeInTheDocument()
  expect(button('Restore seen.txt')).not.toBeInTheDocument()
  expect(button('Empty trash')).toBeInTheDocument()
})

test('an owner limits someone in a folder, and leaves it to the folder above again', async () => {
  await openBrand(true)
  await openSettings()
  fireEvent.click(await screen.findByRole('button', { name: 'Permissions' }))
  const group = within(await screen.findByRole('group', { name: 'Dana' }))
  const box = (name: string) => group.getByRole('checkbox', { name })
  expect(group.getByText('Not limited anywhere')).toBeInTheDocument()

  fireEvent.click(box('Delete for good'))
  await waitFor(() => expect(settings['/Brand']).toEqual(['view', 'edit', 'attach', 'protect']))
  expect(await group.findByText('Set here')).toBeInTheDocument()
  expect(box('Delete for good')).not.toBeChecked()

  // Nothing is possible without view, and everything else brings it along.
  fireEvent.click(box('View'))
  await waitFor(() => expect(settings['/Brand']).toEqual([]))
  await waitFor(() => expect(box('Edit')).not.toBeChecked())
  fireEvent.click(box('Edit'))
  await waitFor(() => expect(settings['/Brand']).toEqual(['view', 'edit']))
  await waitFor(() => expect(box('View')).toBeChecked())

  fireEvent.click(group.getByRole('button', { name: 'Remove the setting for Dana' }))
  expect(await group.findByText('Not limited anywhere')).toBeInTheDocument()
  expect(settings).toEqual({})
})

test('says which folder a setting comes from', async () => {
  settings['/Brand'] = ['view']
  const details = await openFile(true)
  openTab('Access')
  fireEvent.click(details.getByRole('button', { name: 'Permissions' }))
  expect(await details.findByText('Set on the folder /Brand')).toBeInTheDocument()
  expect(details.queryByRole('button', { name: /Remove the setting/ })).not.toBeInTheDocument()
})

test('says why a setting was not saved, and shows what still counts', async () => {
  server.use(http.put('*/api/permissions', () => HttpResponse.json({ detail: 'Account not found' }, { status: 404 })))
  const details = await openFile(true)
  openTab('Access')
  fireEvent.click(details.getByRole('button', { name: 'Permissions' }))
  const box = await details.findByRole('checkbox', { name: 'Edit' })
  fireEvent.click(box)
  expect(await details.findByRole('alert')).toHaveTextContent('Account not found')
  await waitFor(() => expect(box).toBeChecked())
})

test('quick clicks all count', async () => {
  const details = await openFile(true)
  openTab('Access')
  fireEvent.click(details.getByRole('button', { name: 'Permissions' }))
  const box = (name: string) => details.getByRole('checkbox', { name })
  await details.findByRole('checkbox', { name: 'Edit' })

  for (const name of ['Edit', 'Protect', 'Delete for good']) fireEvent.click(box(name))

  await waitFor(() => expect(settings['/Brand/a.txt']).toEqual(['view', 'attach']))
  await waitFor(() => expect(details.getByRole('group', { name: 'Dana' })).toHaveAttribute('aria-busy', 'false'))
  expect(['View', 'Edit', 'Change attachments', 'Protect', 'Delete for good'].filter((name) => (box(name) as HTMLInputElement).checked)).toEqual(['View', 'Change attachments'])
})

test('an agent starts with nothing, and is not offered what it can never do', async () => {
  const editor = { id: '3', name: 'Editor', role: 'agent', hasKey: true }
  server.use(http.get('*/api/permissions', () => HttpResponse.json([{ account: editor, may: [], from: null }])))
  await openBrand(true)
  await openSettings()
  fireEvent.click(await screen.findByRole('button', { name: 'Permissions' }))

  const group = within(await screen.findByRole('group', { name: 'Editor (agent)' }))
  expect(group.getAllByRole('checkbox').map((box) => box.parentElement?.textContent?.trim())).toEqual([
    'View',
    'Edit',
    'Change attachments',
  ])
  expect(group.getByText('Nothing given yet')).toBeInTheDocument()
})
