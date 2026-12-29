import { expect, test } from '@playwright/test'
import { owner } from './test.ts'

// Runs once, on the empty store of each run, before all other tests.
test('the first start asks for an owner, and nothing works before that', async ({ page, request }, testInfo) => {
  expect((await request.get('/api/folders')).status()).toBe(401)
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Create the first owner' })).toBeVisible()
  await expect(page.getByRole('search')).toBeHidden()

  await page.getByLabel('Name').fill(owner.name)
  await page.getByLabel('Password', { exact: true }).fill(owner.password)
  await page.getByLabel('Password again').fill(owner.password)
  await page.screenshot({ path: '../_temporary/playwright/sign-in-first.png' })
  await page.getByRole('button', { name: 'Create owner' }).click()

  await expect(page.getByRole('button', { name: `Account of ${owner.name}` })).toBeVisible()
  await expect(page.getByRole('search')).toBeVisible()
  await page.context().storageState({ path: testInfo.project.metadata.state })
})
