import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'

test('download a file, and open an image at full size', async ({ page, request }) => {
  const folder = `download-${Date.now()}`
  // Each run starts with an empty store, so there is nothing to clean up.
  await request.post('/api/folders', { data: { parent: '/', name: folder } })
  await page.goto('/')

  // Draw a real PNG, wider than a thumbnail so the two cannot be confused.
  const png = Buffer.from(
    await page.evaluate(() => {
      const canvas = document.createElement('canvas')
      canvas.width = 640
      canvas.height = 320
      canvas.getContext('2d')!.fillRect(0, 0, 100, 100)
      return canvas.toDataURL('image/png').split(',')[1]
    }),
    'base64',
  )
  const upload = await request.post('/api/assets', {
    multipart: { folder: `/${folder}`, file: { name: 'wide.png', mimeType: 'image/png', buffer: png } },
  })
  expect(upload.status()).toBe(201)

  await page.getByRole('button', { name: folder }).click()
  await page.getByRole('button', { name: 'wide.png' }).click()

  const downloading = page.waitForEvent('download')
  await page.getByRole('link', { name: 'Download' }).click()
  const download = await downloading
  expect(download.suggestedFilename()).toBe('wide.png')
  expect(await readFile(await download.path())).toEqual(png)

  const opening = page.waitForEvent('popup')
  await page.getByRole('link', { name: 'Open full size' }).click()
  const viewer = await opening
  await expect(viewer.locator('img')).toHaveJSProperty('naturalWidth', 640)
})
