import { expect, owner, test, type APIRequestContext } from '../test.ts'
import { expectRefusal, newAccount, password, unique, type Account } from './client.ts'

// The first owner and the last one are in AccountServiceTest, as all tests here share a server that needs its
// owner. No other file adds owners.

const accounts = async (request: APIRequestContext): Promise<Account[]> =>
  (await request.get('/api/accounts')).json()
const add = (request: APIRequestContext, data: object) => request.post('/api/accounts', { data })
const setRole = (request: APIRequestContext, id: string, role: string) =>
  request.put(`/api/accounts/${id}/role`, { data: { role } })

test('an owner adds, lists and removes accounts', async ({ request, visitor }) => {
  const name = unique('Dana')
  const response = await add(request, { name: `  ${name} `, password, role: 'user' })

  expect(response.status()).toBe(201)
  const account = await response.json()
  // The password is in no answer, also not as a hash.
  expect(account).toEqual({ id: expect.any(String), name, role: 'user' })
  expect(await accounts(request)).toContainEqual(account)
  const dana = await visitor({ name, password })

  expect((await request.delete(`/api/accounts/${account.id}`)).status()).toBe(204)

  expect(await accounts(request)).not.toContainEqual(account)
  expect((await dana.get('/api/folders')).status()).toBe(401)
  await expectRefusal(await request.delete(`/api/accounts/${account.id}`), 404, 'Account not found')
})

test('refuses names and passwords that do not work', async ({ request }) => {
  const { name } = await newAccount(request)
  const [long, short] = ['A name must have 1 to 50 characters', 'A password needs at least 8 characters']
  for (const [data, status, detail] of [
    [{ name: name.toUpperCase(), password }, 409, 'An account with that name already exists'],
    [{ name: ' ', password }, 400, long],
    [{ password }, 400, long],
    [{ name: 'x'.repeat(51), password }, 400, long],
    [{ name: 'line\nbreak', password }, 400, 'A name cannot contain line breaks or other control characters'],
    [{ name: unique('a'), password: '1234567' }, 400, short],
    [{ name: unique('a') }, 400, short],
    [{ name: unique('a'), password: 'é'.repeat(37) }, 400, 'The password is too long'],
  ] as const) {
    await expectRefusal(await add(request, data), status, detail)
  }
  expect((await add(request, { name: unique('a'), password, role: 'king' })).status()).toBe(400)
})

test('a general user cannot manage accounts, and everything else works', async ({ request, visitor }) => {
  const { id, name } = await newAccount(request)
  const person = await visitor({ name, password })
  for (const [method, url] of [
    ['GET', '/api/accounts'],
    ['POST', '/api/accounts'],
    ['DELETE', `/api/accounts/${id}`],
    ['PUT', `/api/accounts/${id}/role`],
    ['PUT', `/api/accounts/${id}/password`],
  ]) {
    await expectRefusal(await person.fetch(url, { method }), 403, 'Only an owner can do this')
  }
  expect((await person.get('/api/trash')).status()).toBe(200)
})

test('becoming an owner, or a general user again, counts at once', async ({ request, visitor }) => {
  const { id, name } = await newAccount(request)
  const person = await visitor({ name, password })

  expect(await (await setRole(request, id, 'owner')).json()).toEqual({ id, name, role: 'owner' })
  expect((await person.get('/api/accounts')).status()).toBe(200)

  // There is another owner, so this one may give it up.
  expect((await setRole(person, id, 'user')).status()).toBe(200)
  expect((await person.get('/api/accounts')).status()).toBe(403)
  expect((await setRole(request, 'missing', 'owner')).status()).toBe(404)
})

test('an owner gives someone a new password, which signs them out', async ({ request, visitor }) => {
  const { id, name } = await newAccount(request)
  const person = await visitor({ name, password })
  const set = (who: string, next: string) =>
    request.put(`/api/accounts/${who}/password`, { data: { password: next } })

  expect((await set(id, 'another long one')).status()).toBe(204)

  expect((await person.get('/api/folders')).status()).toBe(401)
  await visitor({ name, password: 'another long one' })
  expect((await set(id, 'short')).status()).toBe(400)
  const self = (await accounts(request)).find((each) => each.name === owner.name)!
  await expectRefusal(await set(self.id, 'another long one'), 400, 'Use your current password to change your own')
})
