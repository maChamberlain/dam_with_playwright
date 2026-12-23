import { expect, test } from '@playwright/test'

test('search every folder by name and tag, then open a result', async ({ page, request }) => {
  const unique = `${Date.now()}`
  const folder = `search-${unique}`
  await request.post('/api/folders', { data: { parent: '/', name: folder } })
  await request.post('/api/folders', { data: { parent: `/${folder}`, name: 'inner' } })
  async function upload(to: string, name: string) {
    const response = await request.post('/api/assets', {
      multipart: { folder: to, file: { name, mimeType: 'text/plain', buffer: Buffer.from('hello') } },
    })
    expect(response.status()).toBe(201)
  }
  await upload(`/${folder}`, `plan-${unique}.txt`)
  await upload(`/${folder}/inner`, 'notes.txt')
  const described = await request.put(`/api/assets/metadata?path=/${folder}/inner/notes.txt`, {
    data: { title: '', description: '', tags: [`Brand-${unique}`] },
  })
  expect(described.ok()).toBe(true)

  await page.goto('/')
  await page.getByLabel('Search all files').fill(`PLAN-${unique}`)
  await page.getByRole('button', { name: 'Search', exact: true }).click()
  await expect(page.getByRole('cell', { name: `plan-${unique}.txt` })).toBeVisible()
  await expect(page.getByRole('cell', { name: `/${folder}`, exact: true })).toBeVisible()

  await page.getByLabel('Search all files').fill(`brand-${unique}`)
  await page.getByRole('button', { name: 'Search', exact: true }).click()
  await expect(page.getByRole('cell', { name: `/${folder}/inner` })).toBeVisible()
  await expect(page.getByRole('cell', { name: `plan-${unique}.txt` })).toBeHidden()
  await page.getByRole('button', { name: 'notes.txt' }).click()
  await expect(page.getByLabel('Tags')).toHaveValue(`Brand-${unique}`)

  await page.getByRole('button', { name: 'Clear search' }).click()
  await expect(page.getByRole('button', { name: folder })).toBeVisible()
})
