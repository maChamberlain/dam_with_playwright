import { expect, test } from '@playwright/test'

test('upload an image and see its thumbnail appear', async ({ page, request }) => {
  const folder = `thumbnails-${Date.now()}`
  // Each run starts with an empty store, so there is nothing to clean up.
  await request.post('/api/folders', { data: { parent: '/', name: folder } })
  await page.goto('/')
  await page.getByRole('button', { name: folder }).click()

  // Draw a real PNG in the browser, large enough that it has to be scaled down.
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 800
    canvas.height = 400
    canvas.getContext('2d')!.fillRect(0, 0, 400, 400)
    return canvas.toDataURL('image/png').split(',')[1]
  })
  await page.getByLabel('File', { exact: true }).setInputFiles({
    name: 'banner.png',
    mimeType: 'image/png',
    buffer: Buffer.from(png, 'base64'),
  })
  await page.getByRole('button', { name: 'Upload', exact: true }).click()

  const thumbnail = page.getByRole('img', { name: 'Thumbnail of banner.png' })
  await expect(thumbnail).toBeVisible()
  await expect(thumbnail).toHaveJSProperty('naturalWidth', 200)
  await expect(thumbnail).toHaveJSProperty('naturalHeight', 100)
})
