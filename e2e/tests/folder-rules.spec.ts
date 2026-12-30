import { createHere, expect, inTree, test } from './test.ts'

// No delete API yet. Each run starts with an empty store, so unique names are enough.
const unique = (label: string) => `${label}-${Date.now()}-${Math.floor(Math.random() * 1e6)}`

test('the breadcrumb goes back to a parent folder and to the top', async ({ page }) => {
  const top = unique('crumb')
  const breadcrumb = page.getByRole('navigation', { name: 'Breadcrumb' })
  await page.goto('/')
  await createHere(page, top)
  await inTree(page, top).click()
  await createHere(page, 'Middle')
  await inTree(page, 'Middle').click()
  await createHere(page, 'Leaf')
  await expect(inTree(page, 'Leaf')).toBeVisible()

  await breadcrumb.getByRole('button', { name: top }).click()
  await expect(inTree(page, 'Middle')).toBeVisible()
  await expect(breadcrumb.getByRole('button', { name: 'Middle' })).toBeHidden()
  await expect(inTree(page, top)).toHaveAttribute('aria-current', 'page')

  await breadcrumb.getByRole('button', { name: 'All assets' }).click()
  await expect(breadcrumb.getByRole('button', { name: top })).toBeHidden()
  await expect(inTree(page, top)).toBeVisible()
})

test('an invalid name shows why and keeps what was typed', async ({ page }) => {
  await page.goto('/')

  await createHere(page, 'bad/name')

  await expect(page.getByRole('alert')).toContainText('A folder name cannot be blank')
  await expect(page.getByLabel('New folder name')).toHaveValue('bad/name')
  await expect(page.getByRole('button', { name: 'bad/name' })).toBeHidden()
})

test('a parent path cannot escape the asset root', async ({ request }) => {
  for (const parent of ['/..', '/../..']) {
    const name = unique('escape')

    const created = await request.post('/api/folders', { data: { parent, name } })
    const listed = await request.get('/api/folders', { params: { parent } })

    expect(created.status(), `create in ${parent}`).toBe(400)
    expect(listed.status(), `list ${parent}`).toBe(400)
  }
})

test('only one of several simultaneous requests creates a folder', async ({ request }) => {
  for (let round = 0; round < 10; round++) {
    const data = { parent: '/', name: unique('race') }

    const responses = await Promise.all(
      Array.from({ length: 6 }, () => request.post('/api/folders', { data })),
    )

    const statuses = responses.map((response) => response.status()).sort()
    expect(statuses).toEqual([201, 409, 409, 409, 409, 409])
  }
})
