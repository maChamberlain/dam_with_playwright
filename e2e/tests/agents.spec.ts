import { openFolderSettings, chooseFromAccount, expect, openTab, test } from './test.ts'
import { attachToFolder, newFolder, unique, uploaded } from './api/client.ts'

const sideways = () => document.documentElement.scrollWidth - document.documentElement.clientWidth

test('an owner adds an agent, which edits a file with its key until the file is protected', async ({
  page,
  request,
  program,
}) => {
  const folder = await newFolder(request, 'texts')
  const path = `${folder}/brochure.txt`
  await uploaded(request, folder, 'brochure.txt')
  await attachToFolder(request, folder, 'agent-rules.md', 'Use British spelling')
  const name = unique('Editor')
  page.on('dialog', (dialog) => dialog.accept())
  await page.goto('/')

  await chooseFromAccount(page, 'Accounts')
  const form = page.getByRole('form', { name: 'New account' })
  await form.getByLabel('Name').fill(name)
  await form.getByLabel('Role').selectOption('Agent')
  await expect(form.getByLabel('Password')).toBeHidden()
  await page.screenshot({ path: '../_temporary/playwright/agent-form.png' })
  await form.getByRole('button', { name: 'Add account' }).click()
  const field = page.getByRole('textbox', { name: `Key of ${name}` })
  await expect(field).toHaveValue(/^dam_/)
  // All of it can be seen, and is ready to copy.
  expect(await field.evaluate((input) => input.scrollWidth - input.clientWidth)).toBeLessThanOrEqual(0)
  await expect(field).toBeFocused()
  await expect(page.getByRole('row', { name })).toContainText('Agent')
  await page.screenshot({ path: '../_temporary/playwright/agent-key-wide.png' })
  const its = await program(await field.inputValue())
  const load = () => its.get('/api/assets/content', { params: { path } })
  const save = (text: string) =>
    its.put('/api/assets/content', {
      params: { path },
      multipart: { file: { name: 'x', mimeType: 'text/plain', buffer: Buffer.from(text) } },
    })
  expect((await load()).status()).toBe(404)
  await page.getByRole('button', { name: 'Done' }).click()
  await expect(field).toBeHidden()

  await page.getByRole('button', { name: 'Back to files' }).click()
  await page.getByRole('button', { name: folder.slice(1), exact: true }).click()
  const settings = await openFolderSettings(page)
  await settings.getByRole('button', { name: 'Permissions' }).click()
  const group = settings.getByRole('group', { name: `${name} (agent)` })
  await expect(group).toContainText('Nothing given yet')
  await group.getByRole('checkbox', { name: 'Edit' }).check()
  await expect(group).toContainText('Set here')
  await expect(group).toHaveAttribute('aria-busy', 'false')
  await group.scrollIntoViewIfNeeded()
  await page.screenshot({ path: '../_temporary/playwright/agent-permissions.png' })

  expect(await (await load()).text()).toBe('hello')
  expect((await save('colour')).status()).toBe(200)
  // The page does not follow what others change, so open the folder again.
  await page.reload()
  await page.getByRole('button', { name: folder.slice(1), exact: true }).click()
  await page.getByRole('button', { name: 'brochure.txt' }).click()
  const details = page.getByRole('complementary', { name: 'File details' })
  await expect(details).toContainText(name)
  await openTab(page, 'Access')
  await details.getByRole('checkbox', { name: 'Protect file' }).check()
  await expect(page.getByRole('row', { name: 'brochure.txt' })).toContainText('Protected')
  expect((await save('color')).status()).toBe(423)

  await chooseFromAccount(page, 'Accounts')
  await page.setViewportSize({ width: 360, height: 800 })
  await page.getByRole('button', { name: `New key for ${name}` }).click()
  await expect(field).toBeVisible()
  expect((await load()).status()).toBe(401)
  expect(await page.evaluate(sideways)).toBe(0)
  await field.scrollIntoViewIfNeeded()
  await page.screenshot({ path: '../_temporary/playwright/agent-key-narrow.png' })
})
