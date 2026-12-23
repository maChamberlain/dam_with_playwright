import { expect, test, type Page } from '@playwright/test'

/** How far the page scrolls sideways. */
function overflow(page: Page) {
  return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
}

/** 0 is black and 255 is white. */
function brightness(page: Page) {
  return page.evaluate(() => {
    const [red, green, blue] = getComputedStyle(document.body).backgroundColor.match(/\d+/g)!.map(Number)
    return (red + green + blue) / 3
  })
}

test('the page has clear areas, fits a narrow window and follows light or dark', async ({ page, request }) => {
  const unique = `${Date.now()}`
  const folder = `layout-${unique}`
  // Long names with nowhere to break are what push a page sideways.
  const inner = `a_folder_with_a_very_long_name_and_no_spaces_${unique}`
  const file = `a_file_with_a_very_long_name_and_no_spaces_${unique}.docx`
  await request.post('/api/folders', { data: { parent: '/', name: folder } })
  await request.post('/api/folders', { data: { parent: `/${folder}`, name: inner } })
  const response = await request.post('/api/assets', {
    multipart: {
      folder: `/${folder}`,
      file: {
        name: file,
        mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        buffer: Buffer.from('hello'),
      },
    },
  })
  expect(response.status()).toBe(201)

  await page.setViewportSize({ width: 360, height: 800 })
  await page.emulateMedia({ colorScheme: 'light' })
  await page.goto('/')
  await page.getByRole('button', { name: folder }).click()
  await page.getByRole('button', { name: file }).click()
  await expect(page.getByRole('heading', { name: file })).toBeVisible()

  await expect(page.getByRole('banner').getByRole('heading', { name: 'Digital Assets' })).toBeVisible()
  const folders = page.getByRole('region', { name: 'Folder list' })
  await expect(folders.getByRole('button', { name: inner })).toBeVisible()
  const files = page.getByRole('region', { name: 'File list' })
  await expect(files.getByRole('table', { name: 'Files' })).toBeVisible()

  expect(await overflow(page)).toBe(0)
  await page.screenshot({ path: '../_temporary/playwright/layout-narrow-light.png', fullPage: true })
  expect(await brightness(page)).toBeGreaterThan(200)

  await page.emulateMedia({ colorScheme: 'dark' })
  expect(await brightness(page)).toBeLessThan(60)
  await page.screenshot({ path: '../_temporary/playwright/layout-narrow-dark.png', fullPage: true })

  await page.setViewportSize({ width: 1280, height: 800 })
  expect(await overflow(page)).toBe(0)
  await page.screenshot({ path: '../_temporary/playwright/layout-wide-dark.png', fullPage: true })
  await page.emulateMedia({ colorScheme: 'light' })
  await page.screenshot({ path: '../_temporary/playwright/layout-wide-light.png', fullPage: true })

  // Search results have one more column.
  await page.setViewportSize({ width: 360, height: 800 })
  await page.getByLabel('Search all files').fill(file)
  await page.getByRole('button', { name: 'Search', exact: true }).click()
  await expect(files.getByRole('table', { name: 'Search results' })).toBeVisible()
  expect(await overflow(page)).toBe(0)
  await page.screenshot({ path: '../_temporary/playwright/layout-narrow-search.png', fullPage: true })
})
