import { arrowOf, expect, inTree, openFolderSettings, openTab, test } from './test.ts'
import { createFolder, newAccount, newFolder, password, uploaded } from './api/client.ts'

const sideways = () => document.documentElement.scrollWidth - document.documentElement.clientWidth

test('an owner limits someone, who then sees and can do less', async ({ page, request, browser }) => {
  const folder = await newFolder(request, 'plans')
  await createFolder(request, folder, 'secret')
  await uploaded(request, folder, 'open.txt')
  await uploaded(request, folder, 'contract.txt')
  const dana = await newAccount(request, 'Dana')
  await page.goto('/')
  await page.getByRole('button', { name: folder.slice(1), exact: true }).click()
  const folders = page.getByRole('region', { name: 'Folder list' })
  const settings = page.getByRole('region', { name: 'Folder settings' })

  // In the folder she may only view, and the contract she may not even see.
  await openFolderSettings(page)
  await settings.getByRole('button', { name: 'Permissions' }).click()
  const inFolder = settings.getByRole('group', { name: dana.name })
  for (const name of ['Edit', 'Change attachments', 'Protect', 'Delete for good']) {
    await inFolder.getByRole('checkbox', { name }).uncheck()
    await expect(inFolder).toHaveAttribute('aria-busy', 'false')
  }
  await expect(inFolder).toContainText('Set here')
  await page.getByRole('button', { name: 'contract.txt' }).click()
  const details = page.getByRole('complementary', { name: 'File details' })
  await openTab(page, 'Access')
  await details.getByRole('button', { name: 'Permissions' }).click()
  const onFile = details.getByRole('group', { name: dana.name })
  await expect(onFile).toContainText(`Set on the folder ${folder}`)
  await onFile.scrollIntoViewIfNeeded()
  await page.screenshot({ path: '../_temporary/playwright/permissions-wide.png' })
  await onFile.getByRole('checkbox', { name: 'View' }).uncheck()
  await expect(onFile).toContainText('Set here')
  await folders.getByRole('button', { name: 'secret' }).click()
  await openFolderSettings(page)
  await settings.getByRole('button', { name: 'Permissions' }).click()
  await inFolder.getByRole('checkbox', { name: 'View' }).uncheck()
  await expect(inFolder).toContainText('Set here')
  await expect(inFolder).toHaveAttribute('aria-busy', 'false')

  const context = await browser.newContext({ storageState: { cookies: [], origins: [] } })
  const hers = await context.newPage()
  await hers.goto('/')
  await hers.getByLabel('Name').fill(dana.name)
  await hers.getByLabel('Password').fill(password)
  await hers.getByRole('button', { name: 'Sign in' }).click()
  await hers.getByRole('button', { name: folder.slice(1), exact: true }).click()
  await expect(inTree(hers, folder.slice(1))).toHaveAttribute('aria-current', 'page')
  await expect(arrowOf(hers, folder.slice(1))).toBeHidden()
  await expect(hers.getByRole('button', { name: 'contract.txt' })).toBeHidden()
  await hers.getByRole('button', { name: 'open.txt' }).click()
  await expect(hers.getByRole('link', { name: 'Download' })).toBeVisible()
  await expect(hers.getByRole('tab')).toHaveText(['Info', 'Attachments'])
  await openTab(hers, 'Attachments')
  await openFolderSettings(hers)
  for (const name of ['Upload', 'New folder', 'Delete file', 'Add attachment', 'Permissions']) {
    await expect(hers.getByRole('button', { name, exact: true })).toBeHidden()
  }
  await hers.screenshot({ path: '../_temporary/playwright/permissions-view-only.png' })
  await context.close()

  await page.setViewportSize({ width: 360, height: 800 })
  expect(await page.evaluate(sideways)).toBe(0)
})
