import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'
import { afterAll, afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest'
import App from './App.tsx'
import { answer, openNewFolder, question } from './test-steps.ts'

type Account = { id: string; name: string; role: 'owner' | 'user' | 'agent'; hasKey?: boolean }
const olive: Account = { id: '1', name: 'Olive', role: 'owner' }
const dana: Account = { id: '2', name: 'Dana', role: 'user' }
let setUp: boolean
let account: Account | null
let accounts: Account[]
let sent: { what: string; token: string | null; body: unknown }[]

const refusal = (status: number, detail: string) => HttpResponse.json({ detail }, { status })
async function note(request: Request) {
  const body = await request.json().catch(() => null)
  const { pathname } = new URL(request.url)
  sent.push({ what: `${request.method} ${pathname}`, token: request.headers.get('X-XSRF-TOKEN'), body })
  return body as Record<string, string>
}
const only = <T,>(answer: () => T) => (account ? answer() : refusal(401, 'Sign in first'))

const server = setupServer(
  http.get('*/api/status', () => HttpResponse.json({ repository: 'Test Repository' })),
  http.get('*/api/session', () => HttpResponse.json({ setUp, account })),
  http.post('*/api/setup', async ({ request }) => {
    const { name } = await note(request)
    setUp = true
    account = { ...olive, name }
    return HttpResponse.json({ setUp, account }, { status: 201 })
  }),
  http.post('*/api/session', async ({ request }) => {
    const { name, password } = await note(request)
    const found = accounts.find((each) => each.name === name)
    if (!found || password !== 'right') return refusal(401, 'The name or password is wrong')
    account = found
    return HttpResponse.json({ setUp, account })
  }),
  http.delete('*/api/session', async ({ request }) => {
    await note(request)
    account = null
    return new HttpResponse(null, { status: 204 })
  }),
  http.put('*/api/session/password', async ({ request }) => {
    const { current } = await note(request)
    return current === 'right' ? new HttpResponse(null, { status: 204 }) : refusal(400, 'The current password is wrong')
  }),
  http.get('*/api/accounts', () => only(() => HttpResponse.json(accounts))),
  http.post('*/api/accounts', async ({ request }) => {
    const { name, role } = await note(request)
    const agent = role === 'agent'
    const added = { id: '3', name, role: role as Account['role'], ...(agent && { hasKey: true }) }
    accounts = [...accounts, added]
    return HttpResponse.json({ ...added, ...(agent && { key: 'dam_first' }) }, { status: 201 })
  }),
  http.post('*/api/accounts/:id/key', async ({ request, params }) => {
    await note(request)
    accounts = accounts.map((each) => (each.id === params.id ? { ...each, hasKey: true } : each))
    return HttpResponse.json({ ...accounts.find((each) => each.id === params.id), key: 'dam_second' })
  }),
  http.delete('*/api/accounts/:id/key', async ({ request, params }) => {
    await note(request)
    accounts = accounts.map((each) => (each.id === params.id ? { ...each, hasKey: false } : each))
    return new HttpResponse(null, { status: 204 })
  }),
  http.put('*/api/accounts/:id/role', async ({ request, params }) => {
    const { role } = await note(request)
    if (role === 'user' && accounts.filter((each) => each.role === 'owner').length === 1) {
      return refusal(409, 'There must be at least one owner. Make someone else an owner first')
    }
    accounts = accounts.map((each) => (each.id === params.id ? { ...each, role: role as Account['role'] } : each))
    if (account?.id === params.id) account = accounts.find((each) => each.id === params.id)!
    return HttpResponse.json(accounts.find((each) => each.id === params.id))
  }),
  http.put('*/api/accounts/:id/password', async ({ request }) => {
    await note(request)
    return new HttpResponse(null, { status: 204 })
  }),
  http.delete('*/api/accounts/:id', async ({ request, params }) => {
    await note(request)
    accounts = accounts.filter((each) => each.id !== params.id)
    if (account?.id === params.id) account = null
    return new HttpResponse(null, { status: 204 })
  }),
  http.get('*/api/folders', ({ request }) =>
    only(() =>
      HttpResponse.json(
        new URL(request.url).searchParams.get('parent') === '/'
          ? [{ name: 'Marketing', path: '/Marketing', protectedBy: null }]
          : [],
      ),
    ),
  ),
  http.get('*/api/folders/protection', () => only(() => HttpResponse.json({ protectedBy: null, may: ['view', 'edit', 'attach', 'protect', 'delete'] }))),
  http.get('*/api/folders/attachments', () => only(() => HttpResponse.json([]))),
  http.get('*/api/assets', () => only(() => HttpResponse.json({ items: [], total: 0, offset: 0, limit: 20 }))),
)
beforeAll(() => server.listen({ onUnhandledFrame: 'error' }))
beforeEach(() => {
  setUp = true
  account = olive
  accounts = [dana, olive]
  sent = []
  document.cookie = 'XSRF-TOKEN=a-token'
})
afterEach(() => {
  server.resetHandlers()
  vi.restoreAllMocks()
  Reflect.deleteProperty(navigator, 'clipboard')
})
afterAll(() => server.close())

const fill = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
const row = (name: string) => within(screen.getByRole('row', { name: new RegExp(name) }))
async function openMenu(name: string) {
  fireEvent.click(await screen.findByRole('button', { name: `Account of ${name}` }))
  return within(await screen.findByRole('menu', { name: `Account of ${name}` }))
}
const choose = async (name: string, item: string) =>
  fireEvent.click((await openMenu(name)).getByRole('menuitem', { name: item }))
async function openAccounts() {
  render(<App />)
  await choose('Olive', 'Accounts')
  await screen.findByRole('table', { name: 'Accounts' })
}

test('asks for the first owner, and checks that the password was typed twice', async () => {
  setUp = false
  account = null
  render(<App />)
  expect(await screen.findByRole('heading', { name: 'Create the first owner' })).toBeInTheDocument()

  fill('Name', 'Olive')
  fill('Password', 'long enough')
  fill('Password again', 'long enouhg')
  press('Create owner')
  expect(await screen.findByRole('alert')).toHaveTextContent('The passwords are not the same')
  expect(sent).toEqual([])

  fill('Password again', 'long enough')
  press('Create owner')
  expect(await screen.findByRole('button', { name: 'Marketing' })).toBeInTheDocument()
  expect(sent).toEqual([
    { what: 'POST /api/setup', token: 'a-token', body: { name: 'Olive', password: 'long enough' } },
  ])
})

test('signs in, says when that fails, and signs out', async () => {
  account = null
  render(<App />)
  expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument()
  expect(screen.queryByRole('search')).not.toBeInTheDocument()

  fill('Name', 'Dana')
  fill('Password', 'wrong')
  press('Sign in')
  expect(await screen.findByRole('alert')).toHaveTextContent('The name or password is wrong')
  expect(screen.getByLabelText('Name')).toHaveValue('Dana')

  fill('Password', 'right')
  press('Sign in')
  expect(await screen.findByRole('button', { name: 'Marketing' })).toBeInTheDocument()
  expect(screen.getByText('Dana')).toBeInTheDocument()
  // Only owners manage accounts.
  const menu = await openMenu('Dana')
  expect(menu.getAllByRole('menuitem').map((item) => item.textContent)).toEqual(['My password', 'Sign out'])

  fireEvent.click(menu.getByRole('menuitem', { name: 'Sign out' }))
  expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Marketing', hidden: true })).not.toBeInTheDocument()
})

test('a session that ended asks to sign in again, and then goes on where you were', async () => {
  render(<App />)
  fireEvent.click(await screen.findByRole('button', { name: 'Marketing' }))
  await screen.findByRole('button', { name: 'Marketing', current: 'page' })
  openNewFolder()
  fill('New folder name', 'half typed')

  account = null
  press('All assets')
  expect(await screen.findByText('Your session has ended. Sign in again to go on.')).toBeInTheDocument()
  expect(screen.queryByRole('search')).not.toBeInTheDocument()
  fill('Name', 'Olive')
  fill('Password', 'right')
  press('Sign in')

  expect(await screen.findByRole('button', { name: 'Marketing' })).toBeInTheDocument()
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

test('someone else who signs in after that starts afresh', async () => {
  render(<App />)
  fireEvent.click(await screen.findByRole('button', { name: 'Marketing' }))
  await screen.findByRole('button', { name: 'Marketing', current: 'page' })
  openNewFolder()
  fill('New folder name', 'half typed')
  account = null
  press('Create folder')
  server.use(http.post('*/api/folders', () => refusal(401, 'Sign in first')))
  await screen.findByRole('heading', { name: 'Sign in' })
  fill('Name', 'Dana')
  fill('Password', 'right')
  press('Sign in')

  expect(await screen.findByRole('button', { name: 'Marketing' })).toBeInTheDocument()
  openNewFolder()
  expect(screen.getByLabelText('New folder name')).toHaveValue('')
})

test('says when the server cannot be reached', async () => {
  server.use(http.get('*/api/session', () => HttpResponse.error()), http.get('*/api/status', () => HttpResponse.error()))
  render(<App />)
  expect(await screen.findByText('Cannot reach the server')).toBeInTheDocument()
  expect(screen.queryByRole('heading', { name: 'Sign in' })).not.toBeInTheDocument()
})

test('an owner adds, changes and removes accounts', async () => {
  await openAccounts()
  expect(row('Olive').getByText('Owner')).toBeInTheDocument()
  expect(row('Dana').getByText('General user')).toBeInTheDocument()
  // Your own is changed elsewhere, with the current one.
  expect(row('Olive').queryByRole('button', { name: /Set password/ })).not.toBeInTheDocument()

  fill('Name', 'Sam')
  fill('Password', 'long enough')
  press('Add account')
  await screen.findByRole('row', { name: /Sam/ })
  expect(sent.at(-1)?.body).toEqual({ name: 'Sam', password: 'long enough', role: 'user' })
  expect(screen.getByLabelText('Password')).toHaveValue('')

  press('Make Dana an owner')
  expect(question()).toEqual(['Make "Dana" an owner?', 'Owners can change and remove every account, also yours.'])
  answer('Cancel')
  expect(row('Dana').getByText('General user')).toBeInTheDocument()
  press('Make Dana an owner')
  answer('Make owner')
  await waitFor(() => expect(row('Dana').getByText('Owner')).toBeInTheDocument())

  press('Set password for Sam')
  fill('New password for Sam', 'another long one')
  press('Save password')
  expect(await screen.findByText('Sam has a new password and is signed out')).toBeInTheDocument()
  expect(sent.at(-1)).toMatchObject({ what: 'PUT /api/accounts/3/password', body: { password: 'another long one' } })

  press('Remove Sam')
  expect(question()).toEqual(['Remove the account "Sam"?', 'What they uploaded stays.'])
  answer('Remove')
  await waitFor(() => expect(screen.queryByRole('row', { name: /Sam/ })).not.toBeInTheDocument())
})

test('adds an agent and shows its key once', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined)
  // The browser of these tests has no clipboard.
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
  await openAccounts()
  fill('Name', 'Editor')
  fill('Password', 'typed before')
  fill('Role', 'agent')
  expect(screen.queryByLabelText('Password')).not.toBeInTheDocument()
  press('Add account')

  expect(await screen.findByLabelText('Key of Editor')).toHaveValue('dam_first')
  expect(sent.at(-1)?.body).toEqual({ name: 'Editor', role: 'agent' })
  await screen.findByRole('row', { name: /Editor/ })
  expect(row('Editor').getByText('Agent')).toBeInTheDocument()
  expect(row('Editor').queryByRole('button', { name: /password|owner|general user/ })).not.toBeInTheDocument()

  press('Copy key')
  expect(await screen.findByText('Copied')).toBeInTheDocument()
  expect(writeText).toHaveBeenCalledWith('dam_first')
  writeText.mockRejectedValue(new Error('not allowed'))
  press('Copy key')
  expect(await screen.findByText('Could not copy it. Select the key and copy it yourself')).toBeInTheDocument()

  press('Done')
  expect(screen.queryByDisplayValue('dam_first')).not.toBeInTheDocument()
})

test('gives an agent a new key, and cancels it', async () => {
  accounts = [...accounts, { id: '3', name: 'Editor', role: 'agent', hasKey: true }]
  await openAccounts()
  press('New key for Editor')
  expect(question()).toEqual(['Make a new key for "Editor"?', 'The one it has stops working at once.'])
  answer('Make new key')
  expect(await screen.findByLabelText('Key of Editor')).toHaveValue('dam_second')

  press('Cancel the key of Editor')
  expect(question()).toEqual([
    'Cancel the key of "Editor"?',
    'It can do nothing until you make a new one. Its permissions stay.',
  ])
  // A button that only says Cancel would be unclear here.
  answer('Keep key')
  press('Cancel the key of Editor')
  answer('Cancel key')
  expect(await screen.findByText('Agent, without a key')).toBeInTheDocument()
  // It would no longer work.
  expect(screen.queryByLabelText('Key of Editor')).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Cancel the key of Editor' })).not.toBeInTheDocument()

  press('New key for Editor')
  expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  expect(await screen.findByLabelText('Key of Editor')).toBeInTheDocument()
})

test('says why the last owner cannot stop being one', async () => {
  await openAccounts()
  press('Make Olive a general user')
  answer('Make general user')
  expect(await screen.findByRole('alert')).toHaveTextContent('Make someone else an owner first')
  expect(row('Olive').getByText('Owner')).toBeInTheDocument()
})

test('an owner who becomes a general user goes back to the files', async () => {
  accounts = [{ ...dana, role: 'owner' }, olive]
  await openAccounts()
  press('Make Olive a general user')
  answer('Make general user')
  expect(await screen.findByRole('button', { name: 'Marketing' })).toBeInTheDocument()
  const menu = await openMenu('Olive')
  expect(menu.getAllByRole('menuitem').map((item) => item.textContent)).toEqual(['My password', 'Sign out'])
})

test('the account menu stays closed until it is opened, and has everything for an owner', async () => {
  render(<App />)
  const button = await screen.findByRole('button', { name: 'Account of Olive' })
  expect(button).toHaveTextContent('Olive')
  expect(screen.queryByRole('menuitem')).not.toBeInTheDocument()
  const menu = await openMenu('Olive')
  expect(menu.getAllByRole('menuitem').map((item) => item.textContent)).toEqual(['Accounts', 'My password', 'Sign out'])
})

test('changes your own password', async () => {
  render(<App />)
  await choose('Olive', 'My password')
  const type = (current: string) => {
    fill('Current password', current)
    fill('New password', 'another long one')
    fill('New password again', 'another long one')
    press('Change password')
  }

  type('wrong')
  expect(await screen.findByRole('alert')).toHaveTextContent('The current password is wrong')
  type('right')
  expect(await screen.findByText('Your password has changed')).toBeInTheDocument()

  press('Back to files')
  expect(await screen.findByRole('button', { name: 'Marketing' })).toBeInTheDocument()
})
