import { expect, test } from '@playwright/test'

test('create folders, move between them and see them after a reload', async ({ page }) => {
  // No delete API yet. The server is in memory and restarted for each run, so a unique name is enough.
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
