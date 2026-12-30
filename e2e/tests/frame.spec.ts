import { expect, openFolderSettings, test, type Locator, type Page } from './test.ts'
import { createFolder, newFolder, uploaded } from './api/client.ts'

const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

async function box(locator: Locator) {
  const { x, y, width, height } = (await locator.boundingBox())!
  return { left: x, top: y, right: x + width, bottom: y + height }
}

test('folders and trash at the side, search and upload at the top, and the path above the files', async ({ page, request }) => {
  const folder = await newFolder(request, 'frame')
  await createFolder(request, folder, 'inner')
  await uploaded(request, folder, 'notes.txt')
  await page.goto('/')
  await page.getByRole('button', { name: folder.slice(1), exact: true }).click()
  await expect(page.getByRole('button', { name: 'notes.txt' })).toBeVisible()
  const search = page.getByRole('search')
  const upload = page.getByRole('button', { name: 'Upload', exact: true })
  const folders = page.getByRole('region', { name: 'Folder list' })
  const trash = page.getByRole('button', { name: 'Trash', exact: true })
  const path = page.getByRole('navigation', { name: 'Breadcrumb' })
  const files = page.getByRole('region', { name: 'File list' })

  const settings = await openFolderSettings(page)
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme })
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.screenshot({ path: `../_temporary/playwright/frame-wide-${scheme}.png` })
    await page.setViewportSize({ width: 360, height: 800 })
    expect(await overflow(page)).toBe(0)
    await page.screenshot({ path: `../_temporary/playwright/frame-narrow-${scheme}.png`, fullPage: true })
  }

  // One above the other when there is only room for one.
  const narrow = await Promise.all([search, folders, trash, path, settings, files].map(box))
  for (let next = 1; next < narrow.length; next++) {
    expect(narrow[next].top, `part ${next}`).toBeGreaterThanOrEqual(narrow[next - 1].bottom)
  }

  await page.setViewportSize({ width: 1280, height: 800 })
  const [find, send, side, bin, where, list] = await Promise.all([search, upload, folders, trash, path, files].map(box))
  // Search and upload are on one line.
  expect(send.top).toBeLessThan(find.bottom)
  for (const right of [find, send, where, list]) expect(right.left).toBeGreaterThanOrEqual(side.right)
  expect(bin.right).toBeLessThanOrEqual(find.left)
  expect(side.top).toBeCloseTo(find.top, -1)
  expect(where.top).toBeGreaterThanOrEqual(Math.max(find.bottom, send.bottom))
  expect(list.top).toBeGreaterThanOrEqual(where.bottom)

  // It looks like a button, with an icon that adds nothing for screen readers.
  await expect(trash).toHaveCSS('border-top-style', 'solid')
  await expect(trash).not.toHaveCSS('border-top-color', 'rgba(0, 0, 0, 0)')
  await expect(trash).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  await expect(trash.locator('svg[aria-hidden="true"]')).toBeVisible()

  // The side is in the same place in the trash.
  await trash.click()
  await expect(page.getByRole('heading', { name: 'Trash' })).toBeVisible()
  expect((await box(folders)).left).toBe(side.left)
  await page.screenshot({ path: '../_temporary/playwright/frame-trash.png' })
  await folders.getByRole('button', { name: 'inner' }).click()
  await expect(path.getByText('inner')).toBeVisible()
})

test('a line divides Select all from the folders below it', async ({ page, request }) => {
  const folder = await newFolder(request, 'divide')
  const long = 'a_folder_with_a_very_long_name_and_no_spaces_in_it_at_all'
  await createFolder(request, folder, 'inner')
  await createFolder(request, folder, long)
  await page.goto('/')
  await page.getByRole('button', { name: folder.slice(1), exact: true }).click()
  const folders = page.getByRole('region', { name: 'Folder list' })
  const all = folders.locator('label', { hasText: 'Select all' })
  const inner = folders.getByRole('button', { name: 'inner', exact: true })
  await expect(inner).toBeVisible()

  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme })
    for (const width of [1280, 360]) {
      await page.setViewportSize({ width, height: 800 })
      await expect(all).toHaveCSS('border-bottom-width', '1px')
      const [head, list, tick, row] = await Promise.all(
        [all, folders.locator('.tree'), all.getByRole('checkbox'), folders.getByLabel('Select folder inner')].map(box),
      )
      // As wide as the list, and with room on both sides.
      expect(Math.abs(head.left - list.left)).toBeLessThanOrEqual(6)
      expect(Math.abs(head.right - list.right)).toBeLessThanOrEqual(6)
      expect(head.bottom - tick.bottom).toBeGreaterThanOrEqual(8)
      expect(list.top - head.bottom).toBeGreaterThanOrEqual(8)
      // One step further in, as it is inside another folder.
      expect(row.left).toBeGreaterThan(tick.left)
      // The icon keeps its size beside a name that takes more lines.
      const icons = await Promise.all(
        [inner, folders.getByRole('button', { name: long })].map((button) => box(button.locator('svg'))),
      )
      expect(icons[1].left).toBeCloseTo(icons[0].left, 0)
      expect(icons[1].right).toBeCloseTo(icons[0].right, 0)
      expect(await overflow(page)).toBe(0)
      await page.screenshot({ path: `../_temporary/playwright/folders-${width}-${scheme}.png` })
    }
  }
})

test('create a folder and rename it with the keyboard alone', async ({ page, request }) => {
  const folder = await newFolder(request, 'keys')
  await page.goto('/')
  await page.getByRole('button', { name: folder.slice(1), exact: true }).click()

  await page.getByRole('button', { name: 'New folder', exact: true }).focus()
  await page.keyboard.press('Enter')
  await page.keyboard.type('Drafts')
  await page.keyboard.press('Enter')
  const drafts = page.getByRole('region', { name: 'Folder list' }).getByRole('button', { name: 'Drafts' })
  await expect(drafts).toBeVisible()
  await drafts.focus()
  await page.keyboard.press('Enter')

  const settings = page.getByRole('button', { name: 'Folder settings' })
  await settings.focus()
  await page.keyboard.press('Enter')
  // What it opens comes straight after it.
  await page.keyboard.press('Tab')
  await expect(page.getByRole('checkbox', { name: 'Protect folder and everything in it' })).toBeFocused()
  await page.getByLabel('Folder name', { exact: true }).fill('Final')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('navigation', { name: 'Breadcrumb' })).toContainText('Final')
})
