import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import { newFolder, png } from './api/client.ts'

test('upload, preview, rename and download a file with special characters in its name', async ({ page, request }) => {
  // Each of these means something else in a web address unless it is escaped.
  const folder = await newFolder(request, 'R&D #1 + 50% é')
  const name = 'R&D #1 + 50% é.png'
  const renamed = 'Q&A #2 + 60% ü.png'
  const picture = png(400, 200)
  await page.goto('/')
  await page.getByRole('button', { name: folder.slice(1), exact: true }).click()

  await page.getByLabel('File', { exact: true }).setInputFiles({ name, mimeType: 'image/png', buffer: picture })
  await page.getByRole('button', { name: 'Upload', exact: true }).click()
  await expect(page.getByText(`Uploaded ${name}`)).toBeVisible()
  await expect(page.getByRole('img', { name: `Thumbnail of ${name}` })).toHaveJSProperty('naturalWidth', 200)

  await page.getByRole('button', { name, exact: true }).click()
  await page.getByLabel('File name').fill(renamed)
  await page.getByRole('button', { name: 'Rename or move file' }).click()
  await expect(page.getByRole('heading', { name: renamed })).toBeVisible()
  await expect(page.getByRole('img', { name: `Thumbnail of ${renamed}` })).toHaveJSProperty('naturalWidth', 200)

  const downloading = page.waitForEvent('download')
  await page.getByRole('link', { name: 'Download' }).click()
  const download = await downloading
  expect(download.suggestedFilename()).toBe(renamed)
  expect(await readFile(await download.path())).toEqual(picture)
})
