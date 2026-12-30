import { answer, expect, inTree, test } from './test.ts'

test('see files from every folder under All assets, then select and delete files and a folder', async ({
  page,
  request,
}) => {
  const unique = `${Date.now()}`
  const folder = `select-${unique}`
  await request.post('/api/folders', { data: { parent: '/', name: folder } })
  await request.post('/api/folders', { data: { parent: `/${folder}`, name: 'inner' } })
  async function upload(to: string, name: string) {
    const response = await request.post('/api/assets', {
      multipart: { folder: to, file: { name, mimeType: 'text/plain', buffer: Buffer.from('hello') } },
    })
    expect(response.status()).toBe(201)
  }
  // Named to sort first, as All assets also lists the files of tests running at the same time.
  await upload(`/${folder}`, `!one-${unique}.txt`)
  await upload(`/${folder}`, 'two.txt')
  await upload(`/${folder}`, 'keep.txt')
  await upload(`/${folder}/inner`, 'inside.txt')

  await page.goto('/')
  await inTree(page, folder).click()
  await expect(inTree(page, 'inner')).toBeVisible()
  await page.getByRole('button', { name: 'All assets' }).click()
  const row = page.getByRole('row', { name: `!one-${unique}.txt` })
  await expect(row).toBeVisible()
  await expect(row.getByRole('cell', { name: `/${folder}` })).toBeVisible()

  await inTree(page, folder).click()
  await page.getByRole('checkbox', { name: 'Select folder inner' }).check()
  await page.getByRole('checkbox', { name: 'Select all files on this page' }).check()
  await page.getByRole('checkbox', { name: 'Select keep.txt' }).uncheck()
  await expect(page.getByText('3 selected')).toBeVisible()
  await page.screenshot({ path: '../_temporary/playwright/select-wide.png' })

  await page.getByRole('button', { name: 'Delete selected' }).click()
  const asked = await answer(page, 'Move to trash')
  // It stays while the mouse is on it.
  await page.getByRole('group', { name: 'Message' }).hover()

  await expect(inTree(page, 'inner')).toBeHidden()
  await expect(page.getByRole('cell', { name: 'two.txt' })).toBeHidden()
  await expect(page.getByRole('cell', { name: 'keep.txt' })).toBeVisible()
  expect(asked).toContain('Move 1 folder with everything in it and 2 files to the trash?')
  const left = await request.get(`/api/assets?folder=/${folder}&recursive=true`)
  expect((await left.json()).total).toBe(1)

  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect(page.getByText('Restored 3 items')).toBeVisible()
  await expect(page.getByRole('cell', { name: 'two.txt' })).toBeVisible()
  await expect(inTree(page, 'inner')).toBeVisible()
})
