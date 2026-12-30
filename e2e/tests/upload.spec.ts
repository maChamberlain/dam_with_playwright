import { truncate, writeFile } from 'node:fs/promises'
import { expect, test } from './test.ts'
import type { FileChooser } from '@playwright/test'

test('upload a file into a folder, and be told why when it cannot be uploaded', async ({ page, request }, testInfo) => {
  const folder = `upload-${Date.now()}`
  // Each run starts with an empty store, so there is nothing to clean up.
  await request.post('/api/folders', { data: { parent: '/', name: folder } })
  await page.goto('/')
  await page.getByRole('button', { name: folder }).click()

  // As a person does it: the button opens the file picker, and what is picked is uploaded.
  async function upload(...files: Parameters<FileChooser['setFiles']>) {
    const opening = page.waitForEvent('filechooser')
    await page.getByRole('button', { name: 'Upload', exact: true }).click()
    const picker = await opening
    expect(picker.isMultiple()).toBe(true)
    await picker.setFiles(...files)
  }
  const uploadText = (name: string, size: number) =>
    upload({
      name,
      mimeType: 'text/plain',
      buffer: Buffer.alloc(size, 'a'),
    })

  await uploadText('notes.txt', 100_000)
  await expect(page.getByText('Uploaded notes.txt')).toBeVisible()

  // The same one again, too.
  await uploadText('notes.txt', 10)
  await expect(page.getByText('Uploaded notes(1).txt')).toBeVisible()

  // Playwright only accepts in-memory files up to 50 MB.
  const huge = testInfo.outputPath('huge.txt')
  await writeFile(huge, '')
  await truncate(huge, 100 * 1024 * 1024 + 1)
  await upload(huge)
  await expect(page.getByRole('alert')).toHaveText('huge.txt: The file is larger than the upload limit of 100 MB')
  await expect(page.getByRole('button', { name: 'Try failed files again' })).toBeVisible()
  await page.screenshot({ path: '../_temporary/playwright/upload-failed.png' })
})
