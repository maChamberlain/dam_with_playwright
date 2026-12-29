import { expect, owner, test } from './test.ts'
import { newFolder, password, unique } from './api/client.ts'

const sideways = () => document.documentElement.scrollWidth - document.documentElement.clientWidth

test('an owner adds someone, who signs in, uploads a file, and is then removed', async ({ page, request, browser }) => {
  const folder = await newFolder(request, 'shared')
  const name = unique('Dana')
  page.on('dialog', (dialog) => dialog.accept())
  await page.goto('/')
  await page.getByRole('button', { name: 'Accounts' }).click()
  const form = page.getByRole('form', { name: 'New account' })
  await form.getByLabel('Name').fill(name)
  await form.getByLabel('Password').fill(password)
  await form.getByRole('button', { name: 'Add account' }).click()
  const row = page.getByRole('row', { name })
  await expect(row).toContainText('General user')
  await expect(page.getByRole('row', { name: `${owner.name} (you)` })).toContainText('Owner')
  await page.screenshot({ path: '../_temporary/playwright/accounts-wide.png' })

  // Signed out, in a browser of their own.
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] } })
  const theirs = await context.newPage()
  await theirs.goto('/')
  await expect(theirs.getByRole('heading', { name: 'Sign in' })).toBeVisible()
  await theirs.getByLabel('Name').fill(name)
  await theirs.getByLabel('Password').fill('a wrong one')
  await theirs.getByRole('button', { name: 'Sign in' }).click()
  await expect(theirs.getByRole('alert')).toHaveText('The name or password is wrong')
  await theirs.screenshot({ path: '../_temporary/playwright/sign-in-wrong.png' })
  await theirs.getByLabel('Password').fill(password)
  await theirs.getByRole('button', { name: 'Sign in' }).click()
  await theirs.getByRole('button', { name: folder.slice(1), exact: true }).click()
  await expect(theirs.getByRole('button', { name: 'Accounts' })).toBeHidden()
  await theirs
    .getByLabel('File', { exact: true })
    .setInputFiles({ name: 'brief.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') })
  await theirs.getByRole('button', { name: 'Upload' }).click()
  await theirs.getByRole('button', { name: 'brief.txt' }).click()
  await expect(theirs.getByRole('complementary', { name: 'File details' })).toContainText(`Uploaded by${name}`)
  await theirs.screenshot({ path: '../_temporary/playwright/uploaded-by.png' })

  // A reload does not sign them out, but removing the account does.
  await theirs.reload()
  await expect(theirs.getByRole('search')).toBeVisible()
  await row.getByRole('button', { name: `Remove ${name}` }).click()
  await expect(row).toBeHidden()
  await theirs.getByRole('button', { name: folder.slice(1), exact: true }).click()
  await expect(theirs.getByText('Your session has ended')).toBeVisible()
  await context.close()

  await page.setViewportSize({ width: 360, height: 800 })
  expect(await page.evaluate(sideways)).toBe(0)
  await page.screenshot({ path: '../_temporary/playwright/accounts-narrow.png' })
})
