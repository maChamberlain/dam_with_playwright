import { expect, test, type APIRequestContext } from '../test.ts'
import {
  allow,
  attach,
  attachToFolder,
  createFolder,
  expectRefusal,
  list,
  listed,
  newAccount,
  newAgent,
  newFolder,
  password,
  protect,
  protectedNow,
  unique,
  upload,
  uploaded,
  type Account,
  type Permission,
} from './client.ts'

let folder: string
let agent: Account
let key: string
/** Sends requests with the key of the agent. */
let its: APIRequestContext

test.beforeEach(async ({ request, program }) => {
  folder = await newFolder(request, 'agent')
  ;({ account: agent, key } = await newAgent(request))
  its = await program(key)
})

const save = (who: APIRequestContext, path: string, contents: string) =>
  who.put('/api/assets/content', {
    params: { path },
    multipart: { file: { name: 'x', mimeType: 'text/plain', buffer: Buffer.from(contents) } },
  })
const read = async (who: APIRequestContext, path: string) =>
  (await who.get('/api/assets/content', { params: { path } })).text()

test('an agent reads a file with its rules, saves it, and is refused once it is protected', async ({ request }) => {
  const path = `${folder}/brochure.txt`
  await uploaded(request, folder, 'brochure.txt')
  await attachToFolder(request, folder, 'agent-rules.md', 'Use British spelling')
  await allow(request, folder, agent, ['view', 'edit'])

  const params = { path, text: true }
  const rules = await (await its.get('/api/assets/attachments/applying', { params })).json()
  expect(rules).toMatchObject([{ from: folder, name: 'agent-rules.md', text: 'Use British spelling' }])
  expect(await read(its, path)).toBe('hello')
  const saved = await save(its, path, 'colour')

  expect(saved.status()).toBe(200)
  expect(await saved.json()).toMatchObject({ changedBy: agent.name, may: ['view', 'edit'] })
  expect(await read(request, path)).toBe('colour')

  await protectedNow(request, 'file', path)
  await expectRefusal(await save(its, path, 'color'), 423, `"${path}" is protected`)
  expect((await protect(its, 'file', path, false)).status()).toBe(403)
  expect(await read(request, path)).toBe('colour')
})

test('an agent starts with nothing', async ({ request }) => {
  await uploaded(request, folder, 'a.txt')
  expect((await listed(its, '/', { recursive: true })).total).toBe(0)
  expect(await (await its.get('/api/folders')).json()).toEqual([])
  expect(await (await its.get('/api/trash')).json()).toEqual([])
  expect((await (await its.get('/api/assets/search', { params: { q: 'a' } })).json()).total).toBe(0)
  expect((await list(its, folder)).status()).toBe(404)
  await expectRefusal(await upload(its, '/', 'a.txt'), 403, 'You may not change "/"')
  expect((await createFolder(its, '/', unique('new'))).status()).toBe(403)
})

test('an agent can never protect, delete for good, or manage accounts and permissions', async ({ request }) => {
  await uploaded(request, folder, 'a.txt')
  const set = (may: Permission[]) =>
    request.put('/api/permissions', { params: { path: folder, account: agent.id }, data: { may } })
  for (const never of ['protect', 'delete'] as const) {
    await expectRefusal(await set(['view', never]), 400, 'An agent can never protect or delete for good')
  }
  await allow(request, folder, agent, ['view', 'edit', 'attach'])

  expect((await protect(its, 'folder', folder)).status()).toBe(403)
  expect((await attach(its, `${folder}/a.txt`, 'a.md', 'x')).status()).toBe(200)
  expect((await its.delete('/api/assets', { params: { path: `${folder}/a.txt` } })).status()).toBe(200)
  const [item] = (await (await its.get('/api/trash')).json()).filter(({ path }: { path: string }) => path.startsWith(folder))
  expect(item).toMatchObject({ deletedBy: agent.name, may: ['view', 'edit', 'attach'] })
  expect((await its.delete(`/api/trash/${item.id}`)).status()).toBe(403)
  for (const [method, url] of [
    ['GET', '/api/accounts'],
    ['POST', '/api/accounts'],
    ['POST', `/api/accounts/${agent.id}/key`],
    ['PUT', `/api/permissions?path=/&account=${agent.id}`],
  ]) {
    await expectRefusal(await its.fetch(url, { method }), 403, 'Only an owner can do this')
  }
})

test('the key is only in the answer that makes it', async ({ request }) => {
  expect(agent).toEqual({ id: agent.id, name: agent.name, role: 'agent', hasKey: true })
  expect(key).toMatch(/^dam_[\w-]{43}$/)
  const everyone: Account[] = await (await request.get('/api/accounts')).json()
  expect(everyone).toContainEqual(agent)
  expect(JSON.stringify(everyone)).not.toContain(key)
})

test('a new key replaces the old one at once, and a key can be cancelled', async ({ request, program }) => {
  const works = async (who: APIRequestContext) => (await who.get('/api/folders')).status() === 200
  expect(await works(its)).toBe(true)

  const response = await request.post(`/api/accounts/${agent.id}/key`)

  expect(response.status()).toBe(200)
  const next = (await response.json()).key
  expect(next).not.toBe(key)
  await expectRefusal(await its.get('/api/folders'), 401, 'The key is not valid')
  const renewed = await program(next)
  expect(await works(renewed)).toBe(true)

  expect((await request.delete(`/api/accounts/${agent.id}/key`)).status()).toBe(204)
  expect(await works(renewed)).toBe(false)
  const all: { id: string }[] = await (await request.get('/api/accounts')).json()
  expect(all.find(({ id }) => id === agent.id)).toMatchObject({ hasKey: false })

  // It is still there, with its permissions, and can get another key.
  const again = await program((await (await request.post(`/api/accounts/${agent.id}/key`)).json()).key)
  expect(await works(again)).toBe(true)
  await request.delete(`/api/accounts/${agent.id}`)
  expect(await works(again)).toBe(false)
})

test('a wrong key is refused, also beside a session that is signed in', async ({ request, program }) => {
  for (const wrong of ['nonsense', `${key}x`, key.toUpperCase(), ' ']) {
    await expectRefusal(await (await program(wrong)).get('/api/folders'), 401, 'The key is not valid')
  }
  // Or a page elsewhere could use the session without the token.
  const name = unique('forged')
  const headers = { Authorization: 'Bearer nonsense', 'X-XSRF-TOKEN': '' }
  const forged = await request.post('/api/folders', { data: { parent: '/', name }, headers })
  await expectRefusal(forged, 401, 'The key is not valid')
  expect((await list(request, `/${name}`)).status()).toBe(404)
})

test('an agent has no password, and people have no key', async ({ request, visitor }) => {
  const stranger = await visitor()
  for (const secret of ['', key, 'null']) {
    const response = await stranger.post('/api/session', { data: { name: agent.name, password: secret } })
    await expectRefusal(response, 401, 'The name or password is wrong')
  }
  const noPassword = 'An agent has a key and no password'
  const set = { data: { password } }
  await expectRefusal(await request.put(`/api/accounts/${agent.id}/password`, set), 400, noPassword)
  const own = await its.put('/api/session/password', { data: { current: key, password } })
  await expectRefusal(own, 400, noPassword)
  const withPassword = await request.post('/api/accounts', { data: { name: unique('a'), role: 'agent', password } })
  await expectRefusal(withPassword, 400, noPassword)
  const person = await newAccount(request)
  await expectRefusal(await request.post(`/api/accounts/${person.id}/key`), 400, 'Only an agent has a key')
  await expectRefusal(await request.delete(`/api/accounts/${person.id}/key`), 400, 'Only an agent has a key')
})

test('an agent says who it is, and a request with a key starts no session', async () => {
  const response = await its.get('/api/session')
  expect((await response.json()).account).toEqual(agent)
  expect((await its.storageState()).cookies.map(({ name }) => name)).not.toContain('DAM_SESSION')
})
