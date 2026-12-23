import { truncate, writeFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'

test('upload a file into a folder, and be told why when it cannot be uploaded', async ({ page, request }, testInfo) => {
  const folder = `upload-${Date.now()}`
  // Each run starts with an empty store, so there is nothing to clean up.
  await request.post('/api/folders', { data: { parent: '/', name: folder } })
  await page.goto('/')
  await page.getByRole('button', { name: folder }).click()

  const choose = (name: string, size: number) =>
    page.getByLabel('File', { exact: true }).setInputFiles({
      name,
      mimeType: 'text/plain',
      buffer: Buffer.alloc(size, 'a'),
    })
  const upload = page.getByRole('button', { name: 'Upload', exact: true })

  await choose('notes.txt', 100_000)
  await upload.click()
  await expect(page.getByText('Uploaded notes.txt')).toBeVisible()

  await choose('notes.txt', 10)
  await upload.click()
  await expect(page.getByRole('alert')).toHaveText('notes.txt: A file with that name already exists')

  // Playwright only accepts in-memory files up to 50 MB.
  const huge = testInfo.outputPath('huge.txt')
  await writeFile(huge, '')
  await truncate(huge, 100 * 1024 * 1024 + 1)
  await page.getByLabel('File', { exact: true }).setInputFiles(huge)
  await upload.click()
  await expect(page.getByRole('alert')).toHaveText('huge.txt: The file is larger than the upload limit of 100 MB')
})
