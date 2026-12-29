import { expect, openFolderSettings, test } from './test.ts'

test('delete a file, then the folder it was in', async ({ page, request }) => {
  const folder = `delete-${Date.now()}`
  // Each run starts with an empty store, so there is nothing to clean up.
  await request.post('/api/folders', { data: { parent: '/', name: folder } })
  for (const name of ['old.txt', 'other.txt']) {
    const upload = await request.post('/api/assets', {
      multipart: { folder: `/${folder}`, file: { name, mimeType: 'text/plain', buffer: Buffer.from('hello') } },
    })
    expect(upload.status()).toBe(201)
  }
  page.on('dialog', (dialog) => dialog.accept())
  await page.goto('/')
  await page.getByRole('button', { name: folder }).click()

  await page.getByRole('button', { name: 'old.txt' }).click()
  await page.getByRole('button', { name: 'Delete file' }).click()
  await expect(page.getByRole('cell', { name: 'old.txt' })).toBeHidden()
  await expect(page.getByRole('cell', { name: 'other.txt' })).toBeVisible()

  await openFolderSettings(page)
  await page.getByRole('button', { name: 'Delete folder' }).click()
  await expect(page.getByRole('button', { name: folder })).toBeHidden()
  await page.reload()
  await expect(page.getByRole('button', { name: 'All assets' })).toBeVisible()
  await expect(page.getByRole('button', { name: folder })).toBeHidden()
})
