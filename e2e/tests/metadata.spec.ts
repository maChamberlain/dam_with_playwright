import { expect, test } from '@playwright/test'

test('describe a file and find the details still there after reloading', async ({ page, request }) => {
  const folder = `metadata-${Date.now()}`
  // Each run starts with an empty store, so there is nothing to clean up.
  await request.post('/api/folders', { data: { parent: '/', name: folder } })
  const upload = await request.post('/api/assets', {
    multipart: {
      folder: `/${folder}`,
      file: { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') },
    },
  })
  expect(upload.status()).toBe(201)

  async function openDetails() {
    await page.goto('/')
    await page.getByRole('button', { name: folder }).click()
    await page.getByRole('button', { name: 'notes.txt' }).click()
  }

  await openDetails()
  await page.getByLabel('Title').fill('Meeting notes')
  await page.getByLabel('Description').fill('From the kickoff')
  await page.getByLabel('Tags').fill('minutes,  project , Minutes')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('Saved')).toBeVisible()
  await expect(page.getByLabel('Tags')).toHaveValue('minutes, project')

  await openDetails()
  await expect(page.getByLabel('Title')).toHaveValue('Meeting notes')
  await expect(page.getByLabel('Description')).toHaveValue('From the kickoff')
  await expect(page.getByLabel('Tags')).toHaveValue('minutes, project')
})
