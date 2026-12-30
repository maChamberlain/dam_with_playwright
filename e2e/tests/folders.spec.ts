import { createHere, expect, inTree, test } from './test.ts'
import { createFolder, newFolder } from './api/client.ts'

test('create folders, move between them and see them after a reload', async ({ page }) => {
  // No delete API yet. Each run starts with an empty store, so a unique name is enough.
  const name = `e2e-${Date.now()}`
  const create = (folder: string) => createHere(page, folder)
  await page.goto('/')

  await create(name)
  await inTree(page, name).click()
  await expect(inTree(page, name)).toHaveAttribute('aria-current', 'page')

  await create('Child')
  await expect(inTree(page, 'Child')).toBeVisible()

  await page.reload()
  await inTree(page, name).click()
  await expect(inTree(page, 'Child')).toBeVisible()

  await create('Child')
  await expect(page.getByRole('alert')).toHaveText('A folder with that name already exists')
})

test('say so when a folder was deleted elsewhere, and go back', async ({ page, request }) => {
  const parent = await newFolder(request, 'stale')
  for (const name of ['Gone', 'Kept']) expect((await createFolder(request, parent, name)).status()).toBe(201)
  await page.goto('/')
  const parentButton = inTree(page, parent.slice(1))
  await parentButton.click()
  await expect(inTree(page, 'Gone')).toBeVisible()

  // As another user, or another tab, would.
  const deleted = await request.delete('/api/folders', { params: { path: `${parent}/Gone`, recursive: true } })
  expect(deleted.ok()).toBe(true)
  await inTree(page, 'Gone').click()
  await expect(page.getByText('Cannot load files')).toBeVisible()
  await expect(inTree(page, 'Gone')).toBeHidden()

  await parentButton.click()
  await expect(inTree(page, 'Kept')).toBeVisible()
  await expect(inTree(page, 'Gone')).toBeHidden()
})
