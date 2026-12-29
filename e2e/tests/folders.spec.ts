import { expect, test } from '@playwright/test'
import { createFolder, newFolder } from './api/client.ts'

test('create folders, move between them and see them after a reload', async ({ page }) => {
  // No delete API yet. Each run starts with an empty store, so a unique name is enough.
  const name = `e2e-${Date.now()}`
  const create = async (folder: string) => {
    await page.getByLabel('New folder name').fill(folder)
    await page.getByRole('button', { name: 'Create folder' }).click()
  }
  await page.goto('/')

  await create(name)
  await page.getByRole('button', { name }).click()
  await expect(page.getByText('No folders yet')).toBeVisible()

  await create('Child')
  await expect(page.getByRole('button', { name: 'Child' })).toBeVisible()

  await page.reload()
  await page.getByRole('button', { name }).click()
  await expect(page.getByRole('button', { name: 'Child' })).toBeVisible()

  await create('Child')
  await expect(page.getByRole('alert')).toHaveText('A folder with that name already exists')
})

test('say so when a folder was deleted elsewhere, and go back', async ({ page, request }) => {
  const parent = await newFolder(request, 'stale')
  for (const name of ['Gone', 'Kept']) expect((await createFolder(request, parent, name)).status()).toBe(201)
  await page.goto('/')
  const parentButton = page.getByRole('button', { name: parent.slice(1), exact: true })
  await parentButton.click()
  await expect(page.getByRole('button', { name: 'Gone' })).toBeVisible()

  // As another user, or another tab, would.
  const deleted = await request.delete('/api/folders', { params: { path: `${parent}/Gone`, recursive: true } })
  expect(deleted.ok()).toBe(true)
  await page.getByRole('button', { name: 'Gone' }).click()
  await expect(page.getByText('Cannot load folders')).toBeVisible()
  await expect(page.getByText('Cannot load files')).toBeVisible()

  await parentButton.click()
  await expect(page.getByRole('button', { name: 'Kept' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Gone' })).toBeHidden()
})
