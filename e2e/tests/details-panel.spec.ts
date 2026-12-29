import { expect, test, type Locator, type Page } from './test.ts'
import { attached, newFolder, png, unique, uploaded, uploadImage } from './api/client.ts'

async function box(locator: Locator) {
  const found = await locator.boundingBox()
  expect(found).not.toBeNull()
  return found!
}

const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

test('select a file and see its metadata in a panel on the right', async ({ page, request }) => {
  const folder = await newFolder(request, 'details')
  const name = `${unique('photo')}.png`
  await uploaded(request, folder, name, png(400, 300), 'image/png')
  for (let number = 10; number < 30; number++) await uploaded(request, folder, `z-${number}.txt`)
  await page.goto('/')
  await page.getByRole('button', { name: folder.slice(1), exact: true }).click()

  await page.getByRole('button', { name, exact: true }).click()

  const files = page.getByRole('region', { name: 'File list' })
  const panel = page.getByRole('complementary', { name: 'File details' })
  await expect(panel.getByRole('heading', { name })).toBeVisible()
  await expect(panel.getByRole('definition').filter({ hasText: folder })).toBeVisible()
  await expect(page.getByRole('img', { name: `Thumbnail of ${name}` })).toBeVisible()
  for (const width of [1280, 900]) {
    await page.setViewportSize({ width, height: 800 })
    const [left, right] = [await box(files), await box(panel)]
    expect(right.x, `at ${width}`).toBeGreaterThanOrEqual(left.x + left.width)
    expect(await overflow(page), `at ${width}`).toBe(0)
    await page.screenshot({ path: `../_temporary/playwright/details-${width}.png` })
  }

  // It stays in view when a file far down the list is selected.
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.getByRole('button', { name: 'z-28.txt' }).click()
  await expect(panel.getByRole('heading', { name: 'z-28.txt' })).toBeInViewport()

  await page.setViewportSize({ width: 360, height: 800 })
  await page.getByRole('button', { name: 'Close' }).click()
  await expect(panel).toBeHidden()
  await page.getByRole('button', { name, exact: true }).click()
  await expect(panel.getByRole('heading', { name })).toBeInViewport()
  expect(await overflow(page)).toBe(0)
  await page.screenshot({ path: '../_temporary/playwright/details-360.png' })

  // Search results have the same panel.
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.getByLabel('Search all files').fill(name)
  await page.getByRole('button', { name: 'Search', exact: true }).click()
  await page.getByRole('button', { name, exact: true }).click()
  const [results, beside] = [await box(files), await box(panel)]
  expect(beside.x).toBeGreaterThanOrEqual(results.x + results.width)
})

test('open and close the details of a file with the keyboard, without losing your place', async ({ page, request }) => {
  const folder = await newFolder(request, 'keyboard')
  await uploaded(request, folder, 'first.txt')
  await uploaded(request, folder, 'second.txt')
  await page.goto('/')
  await page.getByRole('button', { name: folder.slice(1), exact: true }).click()
  const second = page.getByRole('button', { name: 'second.txt' })
  const panel = page.getByRole('complementary', { name: 'File details' })

  await second.focus()
  await page.keyboard.press('Enter')
  await expect(panel.getByRole('heading', { name: 'second.txt' })).toBeVisible()

  // The panel comes straight after the last file.
  await page.keyboard.press('Tab')
  await expect(panel.getByRole('button', { name: 'Close' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(panel).toBeHidden()
  await expect(second).toBeFocused()
})

test('look at each tab and rename a file with the keyboard alone', async ({ page, request }) => {
  const folder = await newFolder(request, 'tabs')
  await uploadImage(request, folder, 'photo.png')
  await attached(request, `${folder}/photo.png`, 'rules.md', 'Keep it')
  await page.goto('/')
  await page.getByRole('button', { name: folder.slice(1), exact: true }).click()
  await page.getByRole('button', { name: 'photo.png' }).click()
  const panel = page.getByRole('complementary', { name: 'File details' })
  await panel.getByLabel('Title').fill('Half a title')

  const tab = (name: string) => panel.getByRole('tab', { name })
  await tab('Info').focus()
  await page.keyboard.press('ArrowRight')
  await expect(tab('Attachments')).toBeFocused()
  await expect(panel.getByRole('button', { name: 'rules.md' })).toBeVisible()
  await expect(panel.getByLabel('Title')).toBeHidden()
  // From a tab, straight into what it shows.
  await page.keyboard.press('Tab')
  await expect(panel.getByRole('button', { name: 'rules.md' })).toBeFocused()
  await page.screenshot({ path: '../_temporary/playwright/tab-attachments.png' })
  await tab('Attachments').focus()
  await page.keyboard.press('ArrowRight')
  await expect(panel.getByRole('checkbox', { name: 'Protect file' })).toBeVisible()
  await page.screenshot({ path: '../_temporary/playwright/tab-access.png' })

  const move = panel.getByRole('button', { name: 'Rename or move file' })
  const dialog = page.getByRole('dialog', { name: 'Rename or move file' })
  await move.focus()
  await page.keyboard.press('Enter')
  await expect(dialog.getByLabel('File name')).toBeFocused()
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme })
    for (const width of [1280, 320]) {
      await page.setViewportSize({ width, height: 800 })
      expect(await overflow(page), `at ${width}`).toBe(0)
      await expect(dialog).toBeInViewport({ ratio: 1 })
      await page.screenshot({ path: `../_temporary/playwright/dialog-${width}-${scheme}.png` })
    }
  }
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(move).toBeFocused()

  await page.keyboard.press('Enter')
  await dialog.getByLabel('File name').fill('picture.png')
  await page.keyboard.press('Enter')
  await expect(panel.getByRole('heading', { name: 'picture.png' })).toBeVisible()
  await expect(dialog).toBeHidden()
  await expect(move).toBeFocused()
  await tab('Info').click()
  await expect(panel.getByLabel('Title')).toHaveValue('Half a title')
})
