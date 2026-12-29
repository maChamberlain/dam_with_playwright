import { expect, openFolderSettings, test } from './test.ts'

test('rename a file, move it to another folder, then rename that folder', async ({ page, request }) => {
  const folder = `move-${Date.now()}`
  // Each run starts with an empty store, so there is nothing to clean up.
  await request.post('/api/folders', { data: { parent: '/', name: folder } })
  await request.post('/api/folders', { data: { parent: `/${folder}`, name: 'archive' } })
  const upload = await request.post('/api/assets', {
    multipart: {
      folder: `/${folder}`,
      file: { name: 'draft.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') },
    },
  })
  expect(upload.status()).toBe(201)
  await page.goto('/')
  await page.getByRole('button', { name: folder }).click()
  await page.getByRole('button', { name: 'draft.txt' }).click()

  await page.getByLabel('File name').fill('final.txt')
  await page.getByRole('button', { name: 'Rename or move file' }).click()
  await expect(page.getByRole('cell', { name: 'final.txt' })).toBeVisible()

  await page.getByLabel('In folder').fill(`/${folder}/archive`)
  await page.getByRole('button', { name: 'Rename or move file' }).click()
  await expect(page.getByText(`Moved to /${folder}/archive/final.txt`)).toBeVisible()
  await expect(page.getByRole('cell', { name: 'final.txt' })).toBeHidden()

  await page.getByRole('button', { name: 'archive' }).click()
  await openFolderSettings(page)
  await page.getByLabel('Folder name', { exact: true }).fill('old')
  await page.getByRole('button', { name: 'Rename or move folder' }).click()
  await expect(page.getByRole('button', { name: 'old', exact: true })).toBeVisible()

  await page.reload()
  await page.getByRole('button', { name: folder }).click()
  await page.getByRole('button', { name: 'old', exact: true }).click()
  await expect(page.getByRole('cell', { name: 'final.txt' })).toBeVisible()
})
