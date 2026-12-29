import { expect, test } from '@playwright/test'
import { newFolder, png, unique, uploadImage } from './api/client.ts'

test('attach rules to a file, find the file by them, and replace its contents', async ({ page, request }) => {
  const folder = await newFolder(request, 'attach')
  await uploadImage(request, folder, 'banner.png')
  const word = unique('w').replaceAll('-', '')
  page.on('dialog', (dialog) => dialog.accept())
  await page.goto('/')
  await page.getByRole('button', { name: folder.slice(1), exact: true }).click()
  await page.getByRole('button', { name: 'banner.png' }).click()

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

  await page.getByLabel('New contents').setInputFiles({ name: 'v2.png', mimeType: 'image/png', buffer: png(30, 20) })
  await page.getByRole('button', { name: 'Replace contents' }).click()
  await expect(page.getByText('Contents replaced')).toBeVisible()
  await expect(page.getByRole('img', { name: 'Thumbnail of banner.png' })).toHaveJSProperty('naturalWidth', 30)

  await page.setViewportSize({ width: 360, height: 800 })
  await page.getByRole('button', { name: 'agent-rules.md' }).click()
  await expect(page.getByRole('textbox', { name: 'Text', exact: true })).toHaveValue(`# Rules\n\nKeep the ${word} logo on the left.`)
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
  ).toBe(0)
  await page.screenshot({ path: '../_temporary/playwright/attachments-narrow.png' })
})
