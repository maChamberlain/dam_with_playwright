import { expect, test } from '@playwright/test'

test('upload several files by picking them or dropping them on the page', async ({ page, request }) => {
  const folder = `multi-${Date.now()}`
  // Each run starts with an empty store, so there is nothing to clean up.
  await request.post('/api/folders', { data: { parent: '/', name: folder } })
  await request.post('/api/assets', {
    multipart: { folder: `/${folder}`, file: { name: 'taken.txt', mimeType: 'text/plain', buffer: Buffer.from('a') } },
  })
  await page.goto('/')
  await page.getByRole('button', { name: folder }).click()
  await expect(page.getByRole('cell', { name: 'taken.txt' })).toBeVisible()

  const text = (name: string) => ({ name, mimeType: 'text/plain', buffer: Buffer.from('hello') })
  await page.getByLabel('File', { exact: true }).setInputFiles([
    text('one.txt'),
    text('taken.txt'),
    text('bad:name.txt'),
    text('two.txt'),
  ])
  await page.getByRole('button', { name: 'Upload', exact: true }).click()
  await expect(page.getByText('Uploaded one.txt')).toBeVisible()
  await expect(page.getByText('Uploaded two.txt')).toBeVisible()
  await expect(page.getByText('Uploaded taken(1).txt')).toBeVisible()
  await expect(page.getByRole('alert')).toContainText('bad:name.txt: A file name cannot')
  await expect(page.getByRole('cell', { name: 'two.txt' })).toBeVisible()

  // Playwright cannot drag real files from the desktop, so the page builds the drop itself.
  const dataTransfer = await page.evaluateHandle(() => {
    const data = new DataTransfer()
    for (const name of ['three.txt', 'four.txt']) data.items.add(new File(['hello'], name, { type: 'text/plain' }))
    return data
  })
  await page.dispatchEvent('body', 'dragover', { dataTransfer })
  await page.dispatchEvent('body', 'drop', { dataTransfer })
  await expect(page.getByRole('cell', { name: 'three.txt' })).toBeVisible()
  await expect(page.getByRole('cell', { name: 'four.txt' })).toBeVisible()
  await expect(page.getByRole('alert')).toBeHidden()
})
