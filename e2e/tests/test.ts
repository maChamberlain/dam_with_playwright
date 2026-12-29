import { readFileSync } from 'node:fs'
import { test as base, type APIRequestContext, type Page, type PlaywrightWorkerArgs } from '@playwright/test'

export { expect, type APIRequestContext, type APIResponse, type Locator, type Page } from '@playwright/test'

/** The first account of each run, made in owner.setup.ts. Every test is signed in as this one. */
export const owner = { name: 'Olive Owner', password: 'correct horse battery' }

/** Opens the menu of who is signed in, and chooses something from it. */
export async function chooseFromAccount(page: Page, item: 'Accounts' | 'My password' | 'Sign out') {
  await page.getByRole('button', { name: /^Account of / }).click()
  await page.getByRole('menuitem', { name: item }).click()
}

/** Creates a folder in the open one, with the form at the side. */
export async function createHere(page: Page, name: string) {
  const button = page.getByRole('button', { name: 'New folder', exact: true })
  // Another folder starts with the form closed.
  if ((await button.getAttribute('aria-expanded')) === 'false') await button.click()
  await page.getByLabel('New folder name').fill(name)
  await page.getByRole('button', { name: 'Create folder' }).click()
}

/** Opens what belongs to the open folder: its protection, permissions, attachments, name and place. */
export async function openFolderSettings(page: Page) {
  await page.getByRole('button', { name: 'Folder settings', expanded: false }).click()
  return page.getByRole('region', { name: 'Folder settings' })
}

type State = Awaited<ReturnType<APIRequestContext['storageState']>>

const tokenIn = (state: State) => state.cookies.find(({ name }) => name === 'XSRF-TOKEN')?.value ?? ''

type Fixtures = {
  /** Another browser, so to say: signed out, or signed in if given a name and password. */
  visitor: (account?: { name: string; password: string }) => Promise<APIRequestContext>
  /** A program with only a key: no cookies and no token. */
  program: (key: string) => Promise<APIRequestContext>
}

function open(playwright: PlaywrightWorkerArgs['playwright'], baseURL: string | undefined, state: State) {
  // The page sends this header itself. Only requests that a test makes directly need it here.
  const extraHTTPHeaders = { 'X-XSRF-TOKEN': tokenIn(state) }
  return playwright.request.newContext({ baseURL, storageState: state, extraHTTPHeaders })
}

export const test = base.extend<Fixtures>({
  request: async ({ playwright, baseURL, storageState }, use) => {
    const context = await open(playwright, baseURL, JSON.parse(readFileSync(storageState as string, 'utf8')))
    await use(context)
    await context.dispose()
  },
  program: async ({ playwright, baseURL }, use) => {
    const contexts: APIRequestContext[] = []
    await use(async (key) => {
      const context = await playwright.request.newContext({
        baseURL,
        storageState: { cookies: [], origins: [] },
        extraHTTPHeaders: { Authorization: `Bearer ${key}` },
      })
      contexts.push(context)
      return context
    })
    for (const context of contexts) await context.dispose()
  },
  visitor: async ({ playwright, baseURL }, use) => {
    const contexts: APIRequestContext[] = []
    await use(async (account) => {
      // Said, as it would otherwise start with the session of the owner.
      const first = await playwright.request.newContext({ baseURL, storageState: { cookies: [], origins: [] } })
      await first.get('/api/session')
      const context = await open(playwright, baseURL, await first.storageState())
      contexts.push(first, context)
      if (account) {
        const response = await context.post('/api/session', { data: account })
        if (!response.ok()) throw new Error(`${account.name} cannot sign in: ${await response.text()}`)
      }
      return context
    })
    for (const context of contexts) await context.dispose()
  },
})
