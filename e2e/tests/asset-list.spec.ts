import { expect, test } from '@playwright/test'

test('page through the files of a folder and see a new upload in the list', async ({ page, request }) => {
  const folder = `list-${Date.now()}`
  // Each run starts with an empty store, so there is nothing to clean up.
  await request.post('/api/folders', { data: { parent: '/', name: folder } })
  for (let number = 1; number <= 21; number++) {
    const response = await request.post('/api/assets', {
      multipart: {
        folder: `/${folder}`,
        file: {
          name: `file-${String(number).padStart(2, '0')}.txt`,
          mimeType: 'text/plain',
          buffer: Buffer.from('hello'),
        },
      },
    })
    expect(response.status()).toBe(201)
  }
  await page.goto('/')
  await page.getByRole('button', { name: folder }).click()

  await expect(page.getByRole('row', { name: 'file-01.txt text/plain 5 B' })).toBeVisible()
  await expect(page.getByText('1–20 of 21')).toBeVisible()
  await expect(page.getByRole('cell', { name: 'file-21.txt' })).toBeHidden()

  await page.getByRole('button', { name: 'Next page' }).click()
  await expect(page.getByRole('cell', { name: 'file-21.txt' })).toBeVisible()
  await expect(page.getByText('21–21 of 21')).toBeVisible()

  await page.getByLabel('File', { exact: true }).setInputFiles({
    name: 'file-22.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('new'),
  })
  await page.getByRole('button', { name: 'Upload', exact: true }).click()
  await expect(page.getByRole('cell', { name: 'file-22.txt' })).toBeVisible()
  await expect(page.getByText('21–22 of 22')).toBeVisible()
})
