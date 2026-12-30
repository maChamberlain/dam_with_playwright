import { answer, expect, openFolderSettings, openTab, test } from './test.ts'
import { createFolder, newFolder, png, uploaded, uploadImage, word as newWord } from './api/client.ts'

test('attach rules to a file, find the file by them, and replace its contents', async ({ page, request }) => {
  const folder = await newFolder(request, 'attach')
  await uploadImage(request, folder, 'banner.png')
  const word = newWord()
  await page.goto('/')
  await page.getByRole('button', { name: folder.slice(1), exact: true }).click()
  await page.getByRole('button', { name: 'banner.png' }).click()
  await openTab(page, 'Attachments')

  await page.getByRole('button', { name: 'Add attachment' }).click()
  await page.getByLabel('Load from a text file').setInputFiles({
    name: 'agent-rules.md',
    mimeType: 'text/markdown',
    buffer: Buffer.from(`# Rules\n\nKeep the ${word} logo on the left.`),
  })
  await expect(page.getByLabel('Attachment name')).toHaveValue('agent-rules.md')
  await page.getByRole('button', { name: 'Save attachment' }).click()
  await expect(page.getByText('Saved agent-rules.md')).toBeVisible()

  await page.getByRole('button', { name: 'Add attachment' }).click()
  await page.getByLabel('Attachment name').fill('licence.json')
  await page.getByRole('textbox', { name: 'Text', exact: true }).fill('{"licence": }')
  await page.getByRole('button', { name: 'Save attachment' }).click()
  await expect(page.getByRole('alert')).toContainText('"licence.json" is not valid JSON')
  await page.screenshot({ path: '../_temporary/playwright/attachments-wide.png' })
  await page.getByRole('button', { name: 'Cancel' }).click()

  await page.getByLabel('Search all files').fill(`logo ${word}`)
  await page.getByRole('button', { name: 'Search', exact: true }).click()
  await expect(page.getByText('Found in agent-rules.md')).toBeVisible()
  await page.getByRole('button', { name: 'banner.png' }).click()

  await page.getByRole('button', { name: 'Replace contents' }).click()
  const dialog = page.getByRole('dialog', { name: 'Replace contents' })
  await dialog.getByLabel('New contents').setInputFiles({ name: 'v2.png', mimeType: 'image/png', buffer: png(30, 20) })
  await page.screenshot({ path: '../_temporary/playwright/dialog-replace.png' })
  await dialog.getByRole('button', { name: 'Replace contents' }).click()
  await page.screenshot({ path: '../_temporary/playwright/question-over-dialog.png' })
  expect(await answer(page, 'Replace')).toBe('Replace the contents of "banner.png" with "v2.png"? The old contents cannot be brought back.')
  await expect(page.getByText('Contents replaced')).toBeVisible()
  await expect(page.getByRole('img', { name: 'Thumbnail of banner.png' })).toHaveJSProperty('naturalWidth', 30)

  await page.setViewportSize({ width: 360, height: 800 })
  await openTab(page, 'Attachments')
  await page.getByRole('button', { name: 'agent-rules.md' }).click()
  await expect(page.getByRole('textbox', { name: 'Text', exact: true })).toHaveValue(`# Rules\n\nKeep the ${word} logo on the left.`)
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
  ).toBe(0)
  await page.screenshot({ path: '../_temporary/playwright/attachments-narrow.png' })
})

test('attach rules to a folder, and see that they count for a file further inside', async ({ page, request }) => {
  const folder = await newFolder(request, 'house')
  expect((await createFolder(request, folder, 'inner')).status()).toBe(201)
  await uploaded(request, `${folder}/inner`, 'brochure.txt')
  const id = newWord()
  await page.goto('/')
  await page.getByRole('button', { name: folder.slice(1), exact: true }).click()

  await openFolderSettings(page)
  await page.getByRole('button', { name: 'Folder attachments (0)' }).click()
  await page.getByRole('button', { name: 'Add attachment' }).click()
  await page.getByLabel('Attachment name').fill('agent-rules.md')
  await page.getByRole('textbox', { name: 'Text', exact: true }).fill(`Use British ${id} spelling`)
  await page.getByRole('button', { name: 'Save attachment' }).click()
  await expect(page.getByRole('button', { name: 'Folder attachments (1)' })).toBeVisible()
  await page.screenshot({ path: '../_temporary/playwright/folder-attachments-wide.png' })

  await page.getByRole('button', { name: 'inner', exact: true }).click()
  await page.getByRole('button', { name: 'brochure.txt' }).click()
  await openTab(page, 'Attachments')
  const inherited = page.getByRole('list', { name: 'From folders' })
  await expect(inherited).toContainText(`agent-rules.md from ${folder}`)
  await page.setViewportSize({ width: 360, height: 800 })
  await inherited.scrollIntoViewIfNeeded()
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
  ).toBe(0)
  await page.screenshot({ path: '../_temporary/playwright/folder-attachments-narrow.png' })
  await page.setViewportSize({ width: 1280, height: 800 })

  await page.getByLabel('Search all files').fill(id)
  await page.getByRole('button', { name: 'Search', exact: true }).click()
  const found = page.getByRole('list', { name: 'Folders found' })
  await expect(found).toContainText('Found in agent-rules.md')
  await page.screenshot({ path: '../_temporary/playwright/folder-search.png' })
  await found.getByRole('button', { name: folder }).click()
  await page.getByRole('button', { name: 'agent-rules.md' }).click()
  await expect(page.getByRole('textbox', { name: 'Text', exact: true })).toHaveValue(`Use British ${id} spelling`)
})
