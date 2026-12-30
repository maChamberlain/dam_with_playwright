import { readFileSync } from 'node:fs'
import { expect, test as base, type APIRequestContext, type Page, type PlaywrightWorkerArgs } from '@playwright/test'

export { expect, type APIRequestContext, type APIResponse, type Locator, type Page } from '@playwright/test'

/** The first account of each run, made in owner.setup.ts. Every test is signed in as this one. */
export const owner = { name: 'Olive Owner', password: 'correct horse battery' }

/** Opens the menu of who is signed in, and chooses something from it. */
export async function chooseFromAccount(page: Page, item: 'Accounts' | 'My password' | 'Sign out') {
  await page.getByRole('button', { name: /^Account of / }).click()
  await page.getByRole('menuitem', { name: item }).click()
}

/** A folder in the tree at the side. The path above the files may have a button with the same name. */
export const inTree = (page: Page, name: string) =>
  page.getByRole('region', { name: 'Folder list' }).getByRole('button', { name, exact: true })

/** The arrow of a folder, which shows and hides the folders in it. */
export const arrowOf = (page: Page, name: string) => inTree(page, `Folders in ${name}`)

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

/** Shows one of the tabs in the details of a file. */
export const openTab = (page: Page, name: 'Info' | 'Attachments' | 'Access') => page.getByRole('tab', { name }).click()

/** Renames or moves the open file, in its dialog. The button that opens it and the one in it have the same name. */
export async function moveFile(page: Page, label: 'File name' | 'In folder', value: string) {
  await page.getByRole('button', { name: 'Rename or move file' }).click()
  const dialog = page.getByRole('dialog', { name: 'Rename or move file' })
  await dialog.getByLabel(label).fill(value)
  await dialog.getByRole('button', { name: 'Rename or move file' }).click()
  await expect(dialog).toBeHidden()
}

/** Answers the open question with one of its buttons, and returns what it said. */
export async function answer(page: Page, name: string) {
  const asked = page.getByRole('alertdialog')
  const said = await asked.locator('h2, p, li').allTextContents()
  await asked.getByRole('button', { name, exact: true }).click()
  await expect(asked).toBeHidden()
  return said.join(' ')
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
