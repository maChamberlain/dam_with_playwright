import { expect, test } from '@playwright/test'

test('the app shows it is connected to the repository', async ({ page }) => {
  await page.goto('/')

  await expect(page.getByRole('heading', { name: 'Digital Assets' })).toBeVisible()
  await expect(page.getByRole('status')).toHaveText('Connected to Apache Jackrabbit Oak')
})
