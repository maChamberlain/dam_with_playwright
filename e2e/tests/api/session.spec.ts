import { createConnection } from 'node:net'
import { networkInterfaces } from 'node:os'
import { expect, owner, test, type APIRequestContext } from '../test.ts'
import { createFolder, expectRefusal, newAccount, newFolder, password, unique, uploaded } from './client.ts'

const session = async (request: APIRequestContext) => (await request.get('/api/session')).json()
const signIn = (request: APIRequestContext, name: string, secret: string) =>
  request.post('/api/session', { data: { name, password: secret } })

test('nothing but the status can be reached without an account', async ({ request, visitor }) => {
  const folder = await newFolder(request)
  await uploaded(request, folder, 'a.txt')
  const stranger = await visitor()
  const [file, one] = [`path=${folder}/a.txt`, `path=${folder}`]

  for (const [method, url] of [
    ['GET', `/api/assets?folder=${folder}`],
    ['GET', '/api/assets/search?q=a'],
    ['GET', `/api/assets/content?${file}`],
    ['GET', `/api/assets/thumbnail?${file}`],
    ['GET', `/api/assets/attachments?${file}`],
    ['GET', `/api/assets/attachments/content?${file}&name=a.md`],
    ['GET', `/api/assets/attachments/applying?${file}`],
    ['GET', '/api/folders'],
    ['GET', `/api/folders/protection?${one}`],
    ['GET', `/api/folders/attachments?${one}`],
    ['GET', '/api/trash'],
    ['GET', '/api/trash/x/contents'],
    ['GET', '/api/accounts'],
    ['GET', '/api/not-there'],
    ['POST', '/api/assets'],
    ['POST', '/api/folders'],
    ['POST', `/api/assets/move?${file}`],
    ['POST', `/api/folders/move?${one}`],
    ['POST', '/api/trash/x/restore'],
    ['POST', '/api/accounts'],
    ['PUT', `/api/assets/content?${file}`],
    ['PUT', `/api/assets/metadata?${file}`],
    ['PUT', `/api/assets/protection?${file}`],
    ['PUT', `/api/folders/protection?${one}`],
    ['PUT', `/api/assets/attachments?${file}&name=a.md`],
    ['PUT', '/api/session/password'],
    ['DELETE', `/api/assets?${file}`],
    ['DELETE', `/api/folders?${one}&recursive=true`],
    ['DELETE', '/api/trash'],
  ]) {
    await test.step(`${method} ${url}`, async () => {
      await expectRefusal(await stranger.fetch(url, { method }), 401, 'Sign in first')
    })
  }
  expect((await stranger.get('/api/status')).status()).toBe(200)
})

test('signs in and out', async ({ request, visitor }) => {
  const { id, name } = await newAccount(request)
  const person = await visitor()
  expect(await session(person)).toEqual({ setUp: true, account: null })

  // Upper and lower case in the name do not matter.
  const response = await signIn(person, name.toUpperCase(), password)

  expect(response.status()).toBe(200)
  expect(await response.json()).toEqual({ setUp: true, account: { id, name, role: 'user' } })
  expect(await session(person)).toEqual({ setUp: true, account: { id, name, role: 'user' } })
  const cookie = (await person.storageState()).cookies.find((each) => each.name === 'DAM_SESSION')
  expect(cookie).toMatchObject({ httpOnly: true, sameSite: 'Strict' })
  expect((await person.get('/api/folders')).status()).toBe(200)

  expect((await person.delete('/api/session')).status()).toBe(204)
  expect(await session(person)).toEqual({ setUp: true, account: null })
  expect((await person.get('/api/folders')).status()).toBe(401)
})

test('gives a new session at sign in, so that one known before is worth nothing', async ({ visitor }) => {
  const person = await visitor(owner)
  const id = async () => (await person.storageState()).cookies.find(({ name }) => name === 'DAM_SESSION')?.value
  const before = await id()
  expect((await signIn(person, owner.name, owner.password)).status()).toBe(200)
  expect(await id()).not.toBe(before)
})

test('does not say whether the name or the password was wrong', async ({ request, visitor }) => {
  const { name } = await newAccount(request)
  const person = await visitor()
  for (const [who, secret] of [[name, 'not this one'], [unique('nobody'), password], [name, 'x'.repeat(200)]]) {
    await expectRefusal(await signIn(person, who, secret), 401, 'The name or password is wrong')
  }
  await expectRefusal(await person.post('/api/session', { data: {} }), 401, 'The name or password is wrong')
})

test('has to wait after several wrong passwords, even with the right one', async ({ request, visitor }) => {
  const { name } = await newAccount(request)
  const person = await visitor()
  for (let i = 0; i < 5; i++) expect((await signIn(person, name, 'wrong')).status()).toBe(401)

  const refused = await signIn(person, name, password)

  expect(refused.status()).toBe(429)
  expect((await refused.json()).detail).toMatch(/^Too many wrong passwords. Try again in \d+ seconds$/)
})

test('refuses a change from another website, which cannot know the token', async ({ request, playwright, baseURL }) => {
  const name = unique('forged')
  const storageState = await request.storageState()
  const forged = await playwright.request.newContext({ baseURL, storageState })

  const response = await createFolder(forged, '/', name)

  await expectRefusal(response, 403, 'This page is out of date. Reload it and try again')
  await forged.dispose()
  expect((await request.get('/api/folders', { params: { parent: `/${name}` } })).status()).toBe(404)
})

test('changes your own password, which signs you out everywhere else', async ({ request, visitor }) => {
  const { name } = await newAccount(request)
  const here = await visitor({ name, password })
  const elsewhere = await visitor({ name, password })
  const change = (current: string, next: string) =>
    here.put('/api/session/password', { data: { current, password: next } })
  await expectRefusal(await change('not this one', 'another long one'), 400, 'The current password is wrong')
  await expectRefusal(await change(password, 'short'), 400, 'A password needs at least 8 characters')

  expect((await change(password, 'another long one')).status()).toBe(204)

  expect((await here.get('/api/folders')).status()).toBe(200)
  expect((await elsewhere.get('/api/folders')).status()).toBe(401)
  const again = await visitor()
  expect((await signIn(again, name, password)).status()).toBe(401)
  expect((await signIn(again, name, 'another long one')).status()).toBe(200)
})

test('a second first owner is refused', async ({ visitor }) => {
  const stranger = await visitor()
  const response = await stranger.post('/api/setup', { data: { name: unique('mallory'), password } })
  await expectRefusal(response, 409, 'There already is an owner. Sign in instead')
})

test('only this computer can connect to the server', async () => {
  const address = Object.values(networkInterfaces())
    .flat()
    .find((each) => each && !each.internal && each.family === 'IPv4')?.address
  test.skip(!address, 'this computer has no network')
  const port = 8080 + Number(process.env.E2E_PORT_OFFSET ?? 0)
  const connects = (host: string) =>
    new Promise<boolean>((resolve) => {
      const socket = createConnection({ host, port, timeout: 3000 })
      const done = (result: boolean) => {
        socket.destroy()
        resolve(result)
      }
      socket.on('connect', () => done(true)).on('error', () => done(false)).on('timeout', () => done(false))
    })
  expect(await connects('127.0.0.1')).toBe(true)
  expect(await connects(address!)).toBe(false)
})
